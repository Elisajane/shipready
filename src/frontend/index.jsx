/**
 * ShipReady frontend (UI Kit, @forge/react).
 * One resource serves both modules — it branches on the view context:
 *  - jira:issuePanel  -> IssuePanel for the open issue
 *  - jira:projectPage -> ProjectBoard for the whole project
 */

import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
  DynamicTable,
  Heading,
  Inline,
  Link,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  Textfield,
} from '@forge/react';
import { invoke, view } from '@forge/bridge';

const LEVEL_LABEL = { ready: 'Ready to ship', 'at-risk': 'At risk', blocked: 'Blocked' };
const LEVEL_LOZENGE = { ready: 'success', 'at-risk': 'moved', blocked: 'removed' };

function timeAgo(iso) {
  if (!iso) return '—';
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

function IssuePanel({ issueKey }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = async (forceRefresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const result = await invoke('getReadiness', { issueKey, forceRefresh });
      setData(result);
    } catch (e) {
      setError(e.message || 'Could not load readiness.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(false);
  }, [issueKey]);

  if (loading && !data) return <Spinner size="medium" />;
  if (error && !data) {
    return (
      <SectionMessage title="ShipReady could not load" appearance="error">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }
  if (!data) return null;

  const { graph } = data;
  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center">
        <Heading size="medium">{data.summary}</Heading>
        <Lozenge appearance={LEVEL_LOZENGE[data.level]}>{LEVEL_LABEL[data.level]}</Lozenge>
      </Inline>
      <ProgressBar value={data.score / 100} />
      <Text>
        Readiness {data.score}/100 · {data.counts.done} of {data.counts.total} child issues done ·{' '}
        {data.counts.blockers} open blockers · {data.counts.overdue} overdue · {data.counts.unassigned} unassigned
      </Text>

      <Heading size="small">Why this score</Heading>
      <DynamicTable
        head={{
          cells: [
            { key: 'factor', content: 'Factor' },
            { key: 'score', content: 'Score' },
            { key: 'detail', content: 'Detail' },
          ],
        }}
        rows={data.factors.map((f) => ({
          key: f.key,
          cells: [
            { key: 'factor', content: f.label },
            { key: 'score', content: String(f.score) },
            { key: 'detail', content: f.detail },
          ],
        }))}
      />

      {data.blockers.length > 0 && (
        <SectionMessage title="Open blockers" appearance="warning">
          {data.blockers.map((b) => (
            <Text key={`${b.key}-${b.blockedKey}`}>
              {b.key} ({b.statusName}) blocks {b.blockedKey} — {b.summary}
            </Text>
          ))}
        </SectionMessage>
      )}

      <Heading size="small">What to do next</Heading>
      {data.recommendations.map((r, i) => (
        <Text key={i}>• {r}</Text>
      ))}

      <Heading size="small">Connected context — Teamwork Graph</Heading>
      {graph.goals.length > 0 ? (
        graph.goals.map((g) => (
          <Text key={g.name || g.url}>
            Goal: {g.url ? <Link href={g.url} openNewTab>{g.name || g.url}</Link> : g.name}
          </Text>
        ))
      ) : (
        <Text size="small">No goals linked to this work item in the Teamwork Graph.</Text>
      )}
      <Text size="small">
        {graph.pullRequests} linked pull request{graph.pullRequests === 1 ? '' : 's'} ·{' '}
        {graph.deployments} linked deployment{graph.deployments === 1 ? '' : 's'} ·{' '}
        {graph.recentCommenters.length > 0
          ? `Active in the last 14 days: ${graph.recentCommenters.map((c) => `${c.name} (${c.count})`).join(', ')}`
          : 'No comments in the last 14 days.'}
      </Text>
      {graph.errors.length > 0 && (
        <Text size="small">Teamwork Graph notes: {graph.errors.join('; ')}</Text>
      )}

      {data.truncatedChildren && (
        <Text size="small">Showing the first 100 child issues — the project may have more.</Text>
      )}
      <Inline space="space.100" alignBlock="center">
        <Button appearance="subtle" onClick={() => load(true)} isDisabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </Button>
        <Text size="small">
          Updated {timeAgo(data.generatedAt)}
          {data.cached ? ' · cached' : ''}
        </Text>
      </Inline>
    </Stack>
  );
}

function ProjectBoard({ projectKey }) {
  const [board, setBoard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [staleDays, setStaleDays] = useState('14');
  const [saved, setSaved] = useState('');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await invoke('getProjectBoard', { projectKey });
      setBoard(result);
      setStaleDays(String(result.settings?.staleDays ?? 14));
    } catch (e) {
      setError(e.message || 'Could not load the launch board.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [projectKey]);

  const saveSettings = async () => {
    setSaved('');
    try {
      await invoke('saveSettings', { projectKey, staleDays: Number(staleDays) });
      setSaved('Settings saved.');
      await load();
    } catch (e) {
      setSaved(`Could not save: ${e.message}`);
    }
  };

  if (loading && !board) return <Spinner size="medium" />;
  if (error && !board) {
    return (
      <SectionMessage title="ShipReady could not load" appearance="error">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }
  if (!board) return null;

  return (
    <Stack space="space.200">
      <Heading size="medium">ShipReady Launch Board — {projectKey}</Heading>
      <Text>
        Every epic in this project, ranked riskiest first. Scores come from live Jira data:
        completion, blockers, freshness, assignment and due dates. Open an epic to see the
        full breakdown and its connected context from the Teamwork Graph.
      </Text>

      {board.rows.length === 0 ? (
        <SectionMessage title="No epics yet" appearance="information">
          <Text>This project has no epics. Create one and add child issues — it will show up here.</Text>
        </SectionMessage>
      ) : (
        <DynamicTable
          head={{
            cells: [
              { key: 'epic', content: 'Epic' },
              { key: 'score', content: 'Score' },
              { key: 'done', content: 'Done' },
              { key: 'open', content: 'Open' },
              { key: 'blockers', content: 'Blockers' },
              { key: 'updated', content: 'Updated' },
            ],
          }}
          rows={board.rows.map((r) => ({
            key: r.key,
            cells: [
              { key: 'epic', content: `${r.key} — ${r.summary}` },
              {
                key: 'score',
                content: (
                  <Inline space="space.100" alignBlock="center">
                    <Text>{r.score}</Text>
                    <Lozenge appearance={LEVEL_LOZENGE[r.level]}>{LEVEL_LABEL[r.level]}</Lozenge>
                  </Inline>
                ),
              },
              { key: 'done', content: `${r.counts.done}/${r.counts.total}` },
              { key: 'open', content: String(r.counts.open) },
              {
                key: 'blockers',
                content: r.topBlocker ? `${r.counts.blockers} (${r.topBlocker})` : String(r.counts.blockers),
              },
              { key: 'updated', content: timeAgo(r.updated) },
            ],
          }))}
        />
      )}

      {(board.truncatedEpics || board.truncatedChildren) && (
        <Text size="small">Showing the first 50 epics / 100 child issues — the project may have more.</Text>
      )}

      <Heading size="small">Settings</Heading>
      <Text size="small">
        Work untouched for longer than this is counted as stale in the Freshness factor.
      </Text>
      <Inline space="space.100" alignBlock="end">
        <Textfield label="Stale after (days)" defaultValue={staleDays} onChange={(e) => setStaleDays(e.target.value)} />
        <Button appearance="primary" onClick={saveSettings}>Save</Button>
      </Inline>
      {saved && <Text size="small">{saved}</Text>}

      <Inline space="space.100" alignBlock="center">
        <Button appearance="subtle" onClick={load} isDisabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh board'}
        </Button>
        <Text size="small">Updated {timeAgo(board.generatedAt)}</Text>
      </Inline>
    </Stack>
  );
}

const App = () => {
  const [context, setContext] = useState(null);

  useEffect(() => {
    view.getContext().then(setContext).catch(() => setContext({}));
  }, []);

  if (!context) return <Spinner size="medium" />;

  const issueKey = context.extension?.issue?.key;
  const projectKey = context.extension?.project?.key;
  if (issueKey) return <IssuePanel issueKey={issueKey} />;
  if (projectKey) return <ProjectBoard projectKey={projectKey} />;
  return (
    <SectionMessage title="ShipReady" appearance="information">
      <Text>Open this app from a Jira issue or from a project page.</Text>
    </SectionMessage>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
