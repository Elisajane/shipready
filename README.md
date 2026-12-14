# ShipReady — Launch confidence for Jira

**Codegeist 2026 entry — Category: Apps for Software Teams — Bonus: Best apps with Teamwork Graph integration**

ShipReady answers the question every team asks before a release: *"Are we actually ready to ship this?"*

It reads the connected context Atlassian already has — the epic, its child issues, blockers, assignees, due dates, linked goals, pull requests and deployments — and turns it into one explainable readiness score (0–100) per epic, plus a project-wide Launch Board that ranks epics riskiest first.

## What it does

- **Issue panel (`jira:issuePanel`)** — on any Jira issue, ShipReady shows:
  - Readiness score with a clear level: Ready to ship / At risk / Blocked
  - *Why this score*: five weighted factors — Completion (35%), Blockers (25%), Freshness (15%), Assignment (10%), Due dates (15%) — each with its evidence
  - Open blockers, with which issue each one blocks
  - Concrete next steps ("Unblock this epic first — SHIP-9 is still open")
  - Connected context from the **Teamwork Graph**: goals the work contributes to, linked pull requests and deployments, and who has been active in the last 14 days
- **Launch Board (`jira:projectPage`)** — every epic in the project, ranked riskiest first, with a per-project setting (stale-work threshold, default 14 days)
- **Freshness trigger** — when any issue changes, cached scores for that issue and its parent epic are invalidated, so the board never shows yesterday's truth

## How the score works

Every factor is computed from live Jira data, never hardcoded:

| Factor | Weight | Rule |
| --- | --- | --- |
| Completion | 35% | Share of child issues Done |
| Blockers | 25% | −25 per open blocker (min 0) |
| Freshness | 15% | Share of open work updated within the stale threshold |
| Assignment | 10% | Share of open work with an assignee |
| Due dates | 15% | −30 per overdue item (min 0) |

An epic that is itself blocked can never score above 49. A lone issue with no children is scored from its own fields — it is never punished for having no children.

## Teamwork Graph usage (bonus track)

The app calls **only curated queries** (no registration step needed):

- `jiraWorkItemGoals` — goals the work contributes to
- `jiraWorkItemLinkedExternalPullRequests` / `jiraWorkItemLinkedExternalDeployments` — dev context
- `jiraWorkItemComments` (last 14 days) — who is actually active

Every Teamwork Graph call is wrapped so a failure degrades to "no connected context" — the readiness score itself always comes from Jira data alone. All reads run as the current user (`api.asUser()`), so results are permission-filtered.

## Project structure

```
shipready/
├── manifest.yml              # modules, scopes, runtime (validated vs official Forge schema)
├── package.json
├── src/
│   ├── index.js              # function entry: resolver handler + issue-updated trigger
│   ├── scoring.js            # pure readiness logic (tested, no Forge deps)
│   ├── twg.js                # Teamwork Graph curated-query client
│   ├── resolvers/index.js    # getReadiness / getProjectBoard / getSettings / saveSettings
│   └── frontend/index.jsx    # UI Kit: issue panel + launch board
├── test-scoring.mjs          # unit tests for the scoring model
├── test-backend.mjs          # end-to-end test of the real resolvers (stubbed Forge APIs)
└── test-support/             # stubs + ESM loader for the backend test
```

## Run the tests

```bash
npm install
npm test        # 10 tests: 6 scoring + 4 backend end-to-end
```

## Deploy & install — Emily's steps (needs your Atlassian account)

The app is built and validated locally, but deploying needs an Atlassian account — that part is yours:

```bash
npm install -g @forge/cli@latest
forge login                                  # email + API token (id.atlassian.com → API tokens → Forge)
cd shipready
forge register                               # paste the app id it prints into manifest.yml (replaces the placeholder)
forge deploy
forge install --demo-site                    # or install on your own Jira site
```

Then create the installation link for the judges (Devpost asks for it):

1. `forge install` on the demo site, or in the developer console open the app → **Distribution** → **Sharing** → create a share link.
2. Follow [Start sharing your app](https://developer.atlassian.com/platform/forge/share-your-app/) and paste the link into the Devpost submission.

Demo data tip: create a Jira project with 2–3 epics, some done / some open child issues, one blocker link ("Blocks"), and link an epic to a goal — that is exactly what the demo video shows.

## What was verified without an account

- `npm test`: 10/10 pass (scoring model + real resolvers end-to-end against stubbed Jira/TWG/KVS, using the real `route` implementation).
- `manifest.yml` validates against the official Forge manifest schema shipped with the CLI.
- Frontend bundles cleanly with esbuild; every UI Kit component used was checked against `@forge/react` 12.6.0's exports (`DynamicTable`, `Textfield`, `ProgressBar`, …).
- `forge lint` / `forge deploy` / `forge install` need `forge login` — not done here on purpose (no account was created).

## Submission

See [SUBMISSION.md](SUBMISSION.md) for the Devpost draft and [VIDEO_SCRIPT.md](VIDEO_SCRIPT.md) for the demo video script (< 5 minutes). Rules summary: [RULES.md](RULES.md).
