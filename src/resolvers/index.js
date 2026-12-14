/**
 * ShipReady resolvers — the Forge backend.
 *
 * - getReadiness: full analysis for one issue (Jira REST + Teamwork Graph).
 * - getProjectBoard: launch board for a whole project. Uses exactly two
 *   Jira searches (epics, then all children grouped in memory) so the
 *   board stays inside Forge's invocation time limit.
 * - getSettings / saveSettings: per-project thresholds in Forge KVS.
 * - onIssueUpdated (in src/index.js): cache invalidation trigger.
 *
 * NOTE on `route`: Jira paths are built with the `route` template tag —
 * never by concatenating a string. Values interpolated into a `route`
 * template are escaped for their position (path vs query), so JQL and
 * field lists must be passed raw, never pre-encoded.
 */

import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { computeReadiness, extractBlockers, DEFAULT_SETTINGS } from '../scoring.js';
import { fetchGraphContext } from '../twg.js';

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const BOARD_EPIC_LIMIT = 50;
const CHILDREN_LIMIT = 100;

const ISSUE_FIELDS = 'summary,status,issuetype,assignee,duedate,updated,parent,issuelinks,fixVersions,project';

function toIssueSummary(issue) {
  const f = issue.fields || {};
  return {
    id: issue.id,
    key: issue.key,
    summary: f.summary || '',
    statusName: f.status?.name || '',
    statusCategory: f.status?.statusCategory?.key || '',
    typeName: f.issuetype?.name || '',
    assigneeName: f.assignee?.displayName || null,
    dueDate: f.duedate || null,
    updated: f.updated || null,
    parentKey: f.parent?.key || null,
    projectKey: f.project?.key || null,
    fixVersions: (f.fixVersions || []).map((v) => v.name),
    issuelinks: f.issuelinks || [],
  };
}

async function jiraGet(routeObj) {
  const res = await api.asApp().requestJira(routeObj);
  if (!res.ok) {
    throw new Error(`Jira API ${res.status}`);
  }
  return res.json();
}

async function getSettings(projectKey) {
  if (!projectKey) return { ...DEFAULT_SETTINGS };
  const saved = await kvs.get(`settings:${projectKey}`);
  return { ...DEFAULT_SETTINGS, ...(saved || {}) };
}

async function analyseIssue(issueKey, { forceRefresh = false, withGraph = true, context = {} } = {}) {
  const cacheKey = `readiness:${issueKey}`;
  if (!forceRefresh) {
    const cached = await kvs.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
      return { ...cached, cached: true };
    }
  }

  const raw = await jiraGet(route`/rest/api/3/issue/${issueKey}?fields=${ISSUE_FIELDS}`);
  const epic = toIssueSummary(raw);
  const settings = await getSettings(epic.projectKey);

  const jql = `parent = ${issueKey} ORDER BY updated DESC`;
  const kids = await jiraGet(
    route`/rest/api/3/search/jql?jql=${jql}&fields=${ISSUE_FIELDS}&maxResults=${CHILDREN_LIMIT}`,
  );
  const children = (kids.issues || []).map(toIssueSummary);

  const blockers = extractBlockers([epic, ...children]);

  let graph = { goals: [], pullRequests: 0, deployments: 0, recentCommenters: [], errors: [] };
  if (withGraph && context.cloudId && epic.id) {
    graph = await fetchGraphContext({ cloudId: context.cloudId, issueId: epic.id });
  }

  const analysis = computeReadiness({ epic, children, blockers, settings });
  const result = {
    issueKey: epic.key,
    summary: epic.summary,
    statusName: epic.statusName,
    statusCategory: epic.statusCategory,
    typeName: epic.typeName,
    dueDate: epic.dueDate,
    updated: epic.updated,
    fixVersions: epic.fixVersions,
    ...analysis,
    blockers,
    graph,
    settings,
    truncatedChildren: (kids.total ?? 0) > CHILDREN_LIMIT,
    generatedAt: new Date().toISOString(),
    cached: false,
    cachedAt: Date.now(),
  };
  await kvs.set(cacheKey, result);
  return result;
}

const resolver = new Resolver();

resolver.define('getReadiness', async ({ payload, context }) => {
  const issueKey = payload?.issueKey;
  if (!issueKey) throw new Error('getReadiness needs an issueKey.');
  return analyseIssue(issueKey, {
    forceRefresh: Boolean(payload?.forceRefresh),
    context,
  });
});

resolver.define('getProjectBoard', async ({ payload }) => {
  const projectKey = payload?.projectKey;
  if (!projectKey) throw new Error('getProjectBoard needs a projectKey.');
  const settings = await getSettings(projectKey);

  const epicsRes = await jiraGet(
    route`/rest/api/3/search/jql?jql=${`project = ${projectKey} AND issuetype = Epic ORDER BY updated DESC`}&fields=${ISSUE_FIELDS}&maxResults=${BOARD_EPIC_LIMIT}`,
  );
  const epics = (epicsRes.issues || []).map(toIssueSummary);

  const kidsRes = await jiraGet(
    route`/rest/api/3/search/jql?jql=${`project = ${projectKey} AND parent is not EMPTY ORDER BY updated DESC`}&fields=${ISSUE_FIELDS}&maxResults=${CHILDREN_LIMIT}`,
  );
  const childrenByParent = new Map();
  for (const child of (kidsRes.issues || []).map(toIssueSummary)) {
    if (!child.parentKey) continue;
    if (!childrenByParent.has(child.parentKey)) childrenByParent.set(child.parentKey, []);
    childrenByParent.get(child.parentKey).push(child);
  }

  const rows = epics.map((epic) => {
    const children = childrenByParent.get(epic.key) || [];
    const blockers = extractBlockers([epic, ...children]);
    const analysis = computeReadiness({ epic, children, blockers, settings });
    return {
      key: epic.key,
      summary: epic.summary,
      statusName: epic.statusName,
      updated: epic.updated,
      dueDate: epic.dueDate,
      score: analysis.score,
      level: analysis.level,
      counts: analysis.counts,
      topBlocker: blockers[0]?.key || null,
    };
  });
  rows.sort((a, b) => a.score - b.score); // riskiest first

  return {
    projectKey,
    rows,
    truncatedEpics: (epicsRes.total ?? 0) > BOARD_EPIC_LIMIT,
    truncatedChildren: (kidsRes.total ?? 0) > CHILDREN_LIMIT,
    settings,
    generatedAt: new Date().toISOString(),
  };
});

resolver.define('getSettings', async ({ payload }) => {
  return getSettings(payload?.projectKey);
});

resolver.define('saveSettings', async ({ payload }) => {
  const projectKey = payload?.projectKey;
  if (!projectKey) throw new Error('saveSettings needs a projectKey.');
  const staleDays = Number(payload?.staleDays);
  if (!Number.isFinite(staleDays) || staleDays < 1 || staleDays > 90) {
    throw new Error('staleDays must be a number between 1 and 90.');
  }
  const settings = { staleDays };
  await kvs.set(`settings:${projectKey}`, settings);
  return settings;
});

export const handler = resolver.getDefinitions();

/** Trigger helper: drop cached readiness for an issue and its parent epic. */
export async function invalidateReadinessCache(issueKey) {
  await kvs.delete(`readiness:${issueKey}`);
  try {
    const raw = await jiraGet(route`/rest/api/3/issue/${issueKey}?fields=parent`);
    const parentKey = raw?.fields?.parent?.key;
    if (parentKey) await kvs.delete(`readiness:${parentKey}`);
  } catch {
    // Parent lookup is best-effort; the cache expires after 10 minutes anyway.
  }
}
