/**
 * ShipReady scoring — pure functions, no Forge dependencies.
 * A readiness score (0-100) for a Jira epic / parent issue, computed from
 * live Jira data. Every factor is explainable: the panel shows exactly
 * which factor pulled the score down and what to do about it.
 */

export const DEFAULT_SETTINGS = {
  /** An open child untouched for longer than this is "stale". */
  staleDays: 14,
};

/** Weights sum to 100. Factors that don't apply are skipped and the
 *  remaining weights are re-normalised, so a lone issue (no children)
 *  is still scored honestly instead of being punished for having no kids. */
export const WEIGHTS = {
  completion: 35,
  blockers: 25,
  staleness: 15,
  assignment: 10,
  due: 15,
};

const DAY_MS = 24 * 60 * 60 * 1000;

function isDone(issue) {
  return issue?.statusCategory === 'done';
}

function isOverdue(issue, now) {
  if (!issue?.dueDate || isDone(issue)) return false;
  return new Date(`${issue.dueDate}T00:00:00Z`).getTime() < now;
}

function isStale(issue, staleDays, now) {
  if (isDone(issue) || !issue?.updated) return false;
  return now - new Date(issue.updated).getTime() > staleDays * DAY_MS;
}

/**
 * @param {object} input
 * @param {object} input.epic - the parent issue itself
 * @param {Array<object>} input.children - child issues (subtasks / epic children)
 * @param {Array<object>} input.blockers - open blockers: { key, summary, statusName, blockedKey, blockedSummary }
 * @param {object} [input.settings]
 * @param {number} [input.now] - epoch ms, injectable for tests
 * @returns {{ score:number, level:string, factors:Array, counts:object, recommendations:Array<string> }}
 */
export function computeReadiness({ epic, children = [], blockers = [], settings = {}, now = Date.now() }) {
  const { staleDays } = { ...DEFAULT_SETTINGS, ...settings };
  const openChildren = children.filter((c) => !isDone(c));
  const doneChildren = children.filter(isDone);
  const epicBlocked = blockers.some((b) => b.blockedKey === epic.key);

  const factors = [];

  // 1. Completion — share of children Done.
  if (children.length > 0) {
    const pct = Math.round((doneChildren.length / children.length) * 100);
    factors.push({
      key: 'completion',
      label: 'Completion',
      score: pct,
      weight: WEIGHTS.completion,
      detail: `${doneChildren.length} of ${children.length} child issues done`,
    });
  }

  // 2. Blockers — each open blocker costs 25 points.
  const blockerScore = Math.max(0, 100 - 25 * blockers.length);
  factors.push({
    key: 'blockers',
    label: 'Blockers',
    score: blockerScore,
    weight: WEIGHTS.blockers,
    detail:
      blockers.length === 0
        ? 'No open blockers'
        : `${blockers.length} open blocker${blockers.length > 1 ? 's' : ''}: ${blockers
            .map((b) => b.key)
            .join(', ')}`,
  });

  // 3. Staleness — open work untouched for longer than staleDays.
  const stalePool = children.length > 0 ? openChildren : [epic];
  const staleCount = stalePool.filter((c) => isStale(c, staleDays, now)).length;
  const staleScore = stalePool.length === 0 ? 100 : Math.round(((stalePool.length - staleCount) / stalePool.length) * 100);
  factors.push({
    key: 'staleness',
    label: 'Freshness',
    score: staleScore,
    weight: WEIGHTS.staleness,
    detail:
      staleCount === 0
        ? `All open work updated within ${staleDays} days`
        : `${staleCount} open issue${staleCount > 1 ? 's' : ''} untouched for over ${staleDays} days`,
  });

  // 4. Assignment — open work with no assignee.
  const assignPool = children.length > 0 ? openChildren : [epic];
  const unassigned = assignPool.filter((c) => !c.assigneeName).length;
  const assignScore = assignPool.length === 0 ? 100 : Math.round(((assignPool.length - unassigned) / assignPool.length) * 100);
  factors.push({
    key: 'assignment',
    label: 'Assignment',
    score: assignScore,
    weight: WEIGHTS.assignment,
    detail: unassigned === 0 ? 'All open work assigned' : `${unassigned} open issue${unassigned > 1 ? 's' : ''} unassigned`,
  });

  // 5. Due risk — overdue work.
  const duePool = children.length > 0 ? [...openChildren, epic] : [epic];
  const overdue = duePool.filter((c) => isOverdue(c, now));
  const dueScore = Math.max(0, 100 - 30 * overdue.length);
  factors.push({
    key: 'due',
    label: 'Due dates',
    score: dueScore,
    weight: WEIGHTS.due,
    detail:
      overdue.length === 0
        ? 'Nothing overdue'
        : `${overdue.length} overdue: ${overdue.map((c) => c.key).join(', ')}`,
  });

  // Weighted average over applicable factors.
  const totalWeight = factors.reduce((sum, f) => sum + f.weight, 0);
  let score = Math.round(factors.reduce((sum, f) => sum + f.score * f.weight, 0) / totalWeight);

  // An epic that is itself blocked can never be "ready".
  if (epicBlocked) score = Math.min(score, 49);

  const level = score >= 80 ? 'ready' : score >= 50 ? 'at-risk' : 'blocked';

  const recommendations = [];
  if (epicBlocked) {
    const b = blockers.find((x) => x.blockedKey === epic.key);
    recommendations.push(`Unblock this epic first — ${b.key} (${b.summary}) is still open.`);
  }
  const worst = [...factors].sort((a, b) => a.score - b.score)[0];
  if (worst && worst.score < 100) {
    if (worst.key === 'completion' && openChildren.length > 0) {
      recommendations.push(`${openChildren.length} child issue${openChildren.length > 1 ? 's' : ''} still open — oldest: ${openChildren[0].key}.`);
    } else if (worst.key === 'staleness') {
      recommendations.push(`Ping owners of stale work — nothing has moved in over ${staleDays} days.`);
    } else if (worst.key === 'assignment') {
      recommendations.push('Assign the unassigned work before the next stand-up.');
    } else if (worst.key === 'due') {
      recommendations.push('Re-plan or re-date the overdue work — the date has already passed.');
    } else if (worst.key === 'blockers') {
      recommendations.push(`Clear blockers: ${blockers.map((b) => b.key).join(', ')}.`);
    }
  }
  if (recommendations.length === 0) {
    recommendations.push('Nothing dragging this down — safe to plan the release around it.');
  }

  return {
    score,
    level,
    factors,
    counts: {
      total: children.length,
      done: doneChildren.length,
      open: openChildren.length,
      blockers: blockers.length,
      stale: staleCount,
      unassigned,
      overdue: overdue.length,
    },
    recommendations,
  };
}

/**
 * Pull open blockers out of Jira `issuelinks` arrays.
 * A link blocks X when X is on the receiving end: the link has an
 * `inwardIssue` and type name "Blocks" (Jira shows it as "is blocked by").
 * @param {Array<{key:string, summary:string, issuelinks?:Array}>} issues
 * @returns {Array<{key:string, summary:string, statusName:string, blockedKey:string, blockedSummary:string}>}
 */
export function extractBlockers(issues) {
  const out = [];
  for (const issue of issues) {
    for (const link of issue.issuelinks || []) {
      if (link?.type?.name === 'Blocks' && link.inwardIssue) {
        const blocker = link.inwardIssue;
        const statusCategory = blocker?.fields?.status?.statusCategory?.key;
        if (statusCategory !== 'done') {
          out.push({
            key: blocker.key,
            summary: blocker.fields?.summary || '',
            statusName: blocker.fields?.status?.name || '',
            blockedKey: issue.key,
            blockedSummary: issue.summary || '',
          });
        }
      }
    }
  }
  // De-duplicate by blocker key + blocked key.
  const seen = new Set();
  return out.filter((b) => {
    const k = `${b.key}->${b.blockedKey}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
