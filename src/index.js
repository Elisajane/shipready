/**
 * ShipReady — Forge function entry points.
 * `handler` serves the UI resolvers; `onIssueUpdated` is the trigger
 * that keeps cached readiness scores fresh when work changes.
 */

import { handler, invalidateReadinessCache } from './resolvers/index.js';

export { handler };

export async function onIssueUpdated(event) {
  const issueKey = event?.issue?.key;
  if (!issueKey) return;
  await invalidateReadinessCache(issueKey);
}
