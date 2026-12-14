/**
 * Forge API stub for the backend harness.
 * - `route` is the REAL implementation from @forge/api, so the harness
 *   proves the resolvers build valid routes (a bad interpolation throws).
 * - requestJira / requestTeamworkGraph return canned data for a small
 *   fake project (SHIP) with one epic, four children and one blocker.
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const realApi = require('@forge/api');

export const route = realApi.route;

const NOW = new Date('2026-12-05T00:00:00Z').getTime();
const daysAgo = (n) => new Date(NOW - n * 24 * 60 * 60 * 1000).toISOString();

function issue(key, over = {}) {
  return {
    id: String(10000 + Number(key.split('-')[1])),
    key,
    fields: {
      summary: `Issue ${key}`,
      status: { name: 'To Do', statusCategory: { key: 'new' } },
      issuetype: { name: 'Task' },
      assignee: { displayName: 'Mia' },
      duedate: null,
      updated: daysAgo(1),
      parent: null,
      issuelinks: [],
      fixVersions: [],
      project: { key: 'SHIP' },
      ...over.fields,
    },
  };
}

const EPIC = issue('SHIP-1', {
  fields: {
    summary: 'Launch v2',
    status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
    issuetype: { name: 'Epic' },
    duedate: '2026-12-20',
    updated: daysAgo(1),
    issuelinks: [
      {
        type: { name: 'Blocks' },
        inwardIssue: {
          key: 'SHIP-9',
          fields: {
            summary: 'Legal sign-off',
            status: { name: 'Open', statusCategory: { key: 'new' } },
          },
        },
      },
    ],
    fixVersions: [{ name: 'v2.0' }],
  },
});

const EPIC2 = issue('SHIP-10', {
  fields: {
    summary: 'Mobile app',
    status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
    issuetype: { name: 'Epic' },
    duedate: '2026-12-25',
    updated: daysAgo(2),
  },
});

const CHILDREN = [
  issue('SHIP-2', { fields: { summary: 'Done work', status: { name: 'Done', statusCategory: { key: 'done' } }, parent: { key: 'SHIP-1' } } }),
  issue('SHIP-3', { fields: { summary: 'Stale work', updated: daysAgo(30), parent: { key: 'SHIP-1' } } }),
  issue('SHIP-4', { fields: { summary: 'Unassigned work', assignee: null, parent: { key: 'SHIP-1' } } }),
  issue('SHIP-5', { fields: { summary: 'Overdue work', duedate: '2026-11-01', parent: { key: 'SHIP-1' } } }),
];

function cannedJira(url) {
  if (url.includes('/rest/api/3/issue/SHIP-1?')) return EPIC;
  if (url.includes('/rest/api/3/issue/SHIP-10?')) return EPIC2;
  if (url.includes('/rest/api/3/search/jql')) {
    if (url.includes('issuetype') && url.includes('Epic')) {
      return { total: 2, issues: [EPIC, EPIC2] };
    }
    if (url.includes('parent%20is%20not%20EMPTY') || url.includes('parent is not EMPTY')) {
      return { total: 4, issues: CHILDREN };
    }
    if (url.includes('parent')) {
      return { total: 4, issues: CHILDREN };
    }
  }
  throw new Error(`stub has no canned response for ${url}`);
}

function cannedTwg(query) {
  if (query.includes('jiraWorkItemGoals')) {
    return { data: { jiraWorkItemGoals: { edges: [{ node: { name: 'Grow revenue', url: 'https://example.atlassian.net/goal/1' } }] } } };
  }
  if (query.includes('jiraWorkItemLinkedExternalPullRequests')) {
    return { data: { jiraWorkItemLinkedExternalPullRequests: { edges: [{ node: { id: 'pr-1' } }, { node: { id: 'pr-2' } }] } } };
  }
  if (query.includes('jiraWorkItemLinkedExternalDeployments')) {
    return { data: { jiraWorkItemLinkedExternalDeployments: { edges: [{ node: { id: 'dep-1' } }] } } };
  }
  if (query.includes('jiraWorkItemComments')) {
    return {
      data: {
        jiraWorkItemComments: {
          edges: [
            { node: { createdAt: daysAgo(1), author: { name: 'Mia' } } },
            { node: { createdAt: daysAgo(2), author: { name: 'Mia' } } },
            { node: { createdAt: daysAgo(3), author: { name: 'Leo' } } },
          ],
        },
      },
    };
  }
  return { data: {} };
}

const api = {
  asApp: () => ({
    requestJira: async (routeObj) => ({
      ok: true,
      status: 200,
      json: async () => cannedJira(routeObj.value),
    }),
  }),
  asUser: () => ({
    requestTeamworkGraph: async (query) => ({
      ok: true,
      status: 200,
      json: async () => cannedTwg(query),
    }),
  }),
};

export default api;
