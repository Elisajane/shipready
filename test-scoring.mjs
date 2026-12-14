/**
 * Tests for ShipReady scoring (pure logic — runs with plain node, no Forge).
 * Run: npm test
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeReadiness, extractBlockers, DEFAULT_SETTINGS } from './src/scoring.js';

const NOW = new Date('2026-12-05T00:00:00Z').getTime();
const daysAgo = (n) => new Date(NOW - n * 24 * 60 * 60 * 1000).toISOString();

const epic = (over = {}) => ({
  key: 'SHIP-1',
  summary: 'Launch v2',
  statusName: 'In Progress',
  statusCategory: 'indeterminate',
  assigneeName: 'Mia',
  dueDate: '2026-12-20',
  updated: daysAgo(1),
  ...over,
});
const child = (key, over = {}) => ({
  key,
  summary: `Child ${key}`,
  statusName: 'To Do',
  statusCategory: 'new',
  assigneeName: 'Mia',
  dueDate: null,
  updated: daysAgo(1),
  ...over,
});

test('perfect epic scores 100 and is ready', () => {
  const kids = [child('SHIP-2', { statusCategory: 'done', statusName: 'Done' }), child('SHIP-3', { statusCategory: 'done', statusName: 'Done' })];
  const r = computeReadiness({ epic: epic(), children: kids, blockers: [], now: NOW });
  assert.equal(r.score, 100);
  assert.equal(r.level, 'ready');
  assert.equal(r.counts.done, 2);
});

test('half done, one blocker, one stale, one unassigned, one overdue', () => {
  const kids = [
    child('SHIP-2', { statusCategory: 'done', statusName: 'Done' }),
    child('SHIP-3', { updated: daysAgo(30) }),
    child('SHIP-4', { assigneeName: null }),
    child('SHIP-5', { dueDate: '2026-11-01' }),
  ];
  const blockers = [{ key: 'SHIP-9', summary: 'API down', statusName: 'In Progress', blockedKey: 'SHIP-3', blockedSummary: '' }];
  const r = computeReadiness({ epic: epic(), children: kids, blockers, now: NOW });
  // completion 25*0.35=8.75, blockers 75*0.25=18.75, freshness 67*0.15=10.05,
  // assignment 67*0.10=6.7, due 70*0.15=10.5 -> 54.75 -> 55
  assert.equal(r.score, 55);
  assert.equal(r.level, 'at-risk');
  assert.equal(r.counts.blockers, 1);
  assert.equal(r.counts.stale, 1);
  assert.equal(r.counts.unassigned, 1);
  assert.equal(r.counts.overdue, 1);
  assert.ok(r.recommendations.length > 0);
});

test('epic itself blocked caps score at 49', () => {
  const kids = [child('SHIP-2', { statusCategory: 'done', statusName: 'Done' })];
  const blockers = [{ key: 'SHIP-9', summary: 'Legal hold', statusName: 'Open', blockedKey: 'SHIP-1', blockedSummary: '' }];
  const r = computeReadiness({ epic: epic(), children: kids, blockers, now: NOW });
  assert.equal(r.score, 49);
  assert.equal(r.level, 'blocked');
  assert.match(r.recommendations[0], /Unblock this epic first/);
});

test('lone issue without children still scores honestly', () => {
  const r = computeReadiness({ epic: epic(), children: [], blockers: [], now: NOW });
  assert.equal(r.score, 100);
  assert.equal(r.level, 'ready');
  const stale = computeReadiness({ epic: epic({ updated: daysAgo(40), assigneeName: null }), children: [], blockers: [], now: NOW });
  assert.ok(stale.score < 100);
  assert.ok(stale.factors.some((f) => f.key === 'assignment' && f.score === 0));
});

test('extractBlockers only counts open blockers in the right direction', () => {
  const issues = [
    {
      key: 'A-1',
      summary: 'a',
      issuelinks: [
        { type: { name: 'Blocks' }, inwardIssue: { key: 'B-1', fields: { summary: 'b', status: { name: 'Open', statusCategory: { key: 'new' } } } } },
        { type: { name: 'Blocks' }, outwardIssue: { key: 'C-1', fields: { summary: 'c', status: { name: 'Done', statusCategory: { key: 'done' } } } } },
        { type: { name: 'Blocks' }, inwardIssue: { key: 'D-1', fields: { summary: 'd', status: { name: 'Done', statusCategory: { key: 'done' } } } } },
      ],
    },
  ];
  const out = extractBlockers(issues);
  assert.equal(out.length, 1);
  assert.equal(out[0].key, 'B-1');
  assert.equal(out[0].blockedKey, 'A-1');
});

test('default stale threshold is 14 days', () => {
  assert.equal(DEFAULT_SETTINGS.staleDays, 14);
});
