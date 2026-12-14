/**
 * End-to-end backend test: runs the REAL resolvers in plain node with
 * Forge imports redirected to local stubs (see test-support/).
 * Proves the route construction, Jira reads, TWG reads, scoring,
 * caching and settings all work together. Run: node test-backend.mjs
 */
import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';

register('./test-support/loader.mjs', import.meta.url);
const { handler } = await import('./src/resolvers/index.js');

const CTX = { cloudId: 'cloud-1', accountId: 'acc-1' };

async function call(functionKey, payload) {
  return handler({ call: { functionKey, payload }, context: CTX });
}

test('getReadiness computes the full analysis incl. Teamwork Graph', async () => {
  const r = await call('getReadiness', { issueKey: 'SHIP-1' });
  assert.equal(r.issueKey, 'SHIP-1');
  assert.equal(r.summary, 'Launch v2');
  assert.equal(r.score, 49); // epic itself blocked -> capped at 49
  assert.equal(r.level, 'blocked');
  assert.equal(r.counts.total, 4);
  assert.equal(r.counts.done, 1);
  assert.equal(r.counts.blockers, 1);
  assert.equal(r.blockers[0].key, 'SHIP-9');
  assert.equal(r.graph.goals.length, 1);
  assert.equal(r.graph.goals[0].name, 'Grow revenue');
  assert.equal(r.graph.pullRequests, 2);
  assert.equal(r.graph.deployments, 1);
  assert.deepEqual(r.graph.recentCommenters, [
    { name: 'Mia', count: 2 },
    { name: 'Leo', count: 1 },
  ]);
  assert.deepEqual(r.graph.errors, []);
  assert.match(r.recommendations[0], /Unblock this epic first/);
  assert.equal(r.cached, false);
});

test('getReadiness serves the cached result on the second call', async () => {
  const first = await call('getReadiness', { issueKey: 'SHIP-1' });
  assert.equal(first.cached, true); // cached by the previous test
  const fresh = await call('getReadiness', { issueKey: 'SHIP-1', forceRefresh: true });
  assert.equal(fresh.cached, false);
  assert.equal(fresh.score, 49);
});

test('getProjectBoard ranks riskiest epic first', async () => {
  const b = await call('getProjectBoard', { projectKey: 'SHIP' });
  assert.equal(b.rows.length, 2);
  assert.equal(b.rows[0].key, 'SHIP-1');
  assert.equal(b.rows[0].score, 49);
  assert.equal(b.rows[1].key, 'SHIP-10');
  assert.equal(b.rows[1].score, 100);
  assert.equal(b.rows[0].counts.total, 4);
});

test('settings round-trip and validation', async () => {
  const saved = await call('saveSettings', { projectKey: 'SHIP', staleDays: 30 });
  assert.equal(saved.staleDays, 30);
  const got = await call('getSettings', { projectKey: 'SHIP' });
  assert.equal(got.staleDays, 30);
  await assert.rejects(call('saveSettings', { projectKey: 'SHIP', staleDays: 0 }), /between 1 and 90/);
});
