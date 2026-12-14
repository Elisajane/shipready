/**
 * Teamwork Graph client for ShipReady.
 *
 * Uses ONLY curated queries — typed GraphQL fields that need no
 * registration step (docs: "Curated queries", developer.atlassian.com).
 * Every call is permission-filtered for the current user and is wrapped
 * so a failure degrades to "no connected context" instead of breaking
 * the readiness score, which is always computed from Jira data alone.
 *
 * Field shapes below are the ones proven by Atlassian's own tutorial
 * ("Call the Teamwork Graph API") and by the Codegeist 2026 Rovo-agent
 * tutorial: JiraWorkItem { key summary webUrl status { name } },
 * AtlassianGoal { name url },
 * JiraWorkItemComment { createdAt author { name ... on AtlassianUser { accountId } } },
 * AtlassianTeam { id displayName }.
 */

import api from '@forge/api';

/** Build a Jira work-item ARI: ari:cloud:jira:{cloudId}:issue/{issueId} */
export function workItemAri(cloudId, issueId) {
  return `ari:cloud:jira:${cloudId}:issue/${issueId}`;
}

const QUERIES = {
  goals: `query shipready_issueGoals($id: ID!, $first: Int) {
    jiraWorkItemGoals(id: $id, first: $first) {
      edges { node { ... on AtlassianGoal { id name url } } }
      pageInfo { hasNextPage }
    }
  }`,
  pullRequests: `query shipready_issuePullRequests($id: ID!, $first: Int) {
    jiraWorkItemLinkedExternalPullRequests(id: $id, first: $first) {
      edges { node { ... on ExternalPullRequest { id } } }
      pageInfo { hasNextPage }
    }
  }`,
  deployments: `query shipready_issueDeployments($id: ID!, $first: Int) {
    jiraWorkItemLinkedExternalDeployments(id: $id, first: $first) {
      edges { node { ... on ExternalDeployment { id } } }
      pageInfo { hasNextPage }
    }
  }`,
  comments: `query shipready_issueComments($id: ID!, $since: String!, $first: Int) {
    jiraWorkItemComments(id: $id, since: $since, first: $first) {
      edges { node { ... on JiraWorkItemComment { createdAt author { name ... on AtlassianUser { accountId } } } } }
      pageInfo { hasNextPage }
    }
  }`,
};

function edgesOf(data, fieldName) {
  const field = data?.[fieldName];
  if (!field || !Array.isArray(field.edges)) return [];
  return field.edges.map((e) => e?.node).filter(Boolean);
}

async function runQuery(query, variables) {
  const response = await api.asUser().requestTeamworkGraph(query, variables);
  const json = await response.json();
  if (json?.errors?.length) {
    throw new Error(json.errors.map((e) => e.message || 'Teamwork Graph error').join('; '));
  }
  return json?.data || {};
}

/**
 * Fetch connected context for one work item from Teamwork Graph.
 * Never throws: every query failure is collected into `errors` and the
 * missing section is returned empty.
 *
 * @param {{ cloudId:string, issueId:string|number }} input
 * @returns {Promise<{ goals:Array, pullRequests:number, deployments:number, recentCommenters:Array, errors:Array<string> }>}
 */
export async function fetchGraphContext({ cloudId, issueId }) {
  const ari = workItemAri(cloudId, issueId);
  const errors = [];
  const result = { goals: [], pullRequests: 0, deployments: 0, recentCommenters: [], errors };

  const jobs = [
    {
      key: 'goals',
      run: async () => {
        const data = await runQuery(QUERIES.goals, { id: ari, first: 10 });
        result.goals = edgesOf(data, 'jiraWorkItemGoals').map((g) => ({ name: g.name, url: g.url }));
      },
    },
    {
      key: 'pull requests',
      run: async () => {
        const data = await runQuery(QUERIES.pullRequests, { id: ari, first: 10 });
        result.pullRequests = edgesOf(data, 'jiraWorkItemLinkedExternalPullRequests').length;
      },
    },
    {
      key: 'deployments',
      run: async () => {
        const data = await runQuery(QUERIES.deployments, { id: ari, first: 10 });
        result.deployments = edgesOf(data, 'jiraWorkItemLinkedExternalDeployments').length;
      },
    },
    {
      key: 'recent comments',
      run: async () => {
        const data = await runQuery(QUERIES.comments, { id: ari, since: 'P14D', first: 10 });
        const byAuthor = new Map();
        for (const c of edgesOf(data, 'jiraWorkItemComments')) {
          const name = c?.author?.name || 'Someone';
          byAuthor.set(name, (byAuthor.get(name) || 0) + 1);
        }
        result.recentCommenters = [...byAuthor.entries()]
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count);
      },
    },
  ];

  await Promise.all(
    jobs.map(async (job) => {
      try {
        await job.run();
      } catch (e) {
        errors.push(`${job.key} could not be read (${e.message})`);
      }
    }),
  );

  return result;
}
