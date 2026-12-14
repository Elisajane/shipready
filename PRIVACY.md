# ShipReady — Privacy Policy

ShipReady is a Forge app for Jira that shows launch-readiness scores for
epics. It is built and operated by R Sukmo for the Atlassian Codegeist 2026
hackathon.

## What data ShipReady accesses

- Jira work items in the site where the app is installed: summaries,
  statuses, assignees, due dates, update times, parent/child links, issue
  links, and fix versions. This data is read through the Jira REST API with
  the app's own permissions and is only used to compute readiness scores.
- Connected context from the Atlassian Teamwork Graph: goals, pull
  requests, deployments, and recent commenters linked to a work item,
  shown inside Jira to users who already have access to that work item.

## What ShipReady stores

- Computed readiness results are cached in Atlassian Forge storage (KVS)
  for up to 10 minutes, and per-project settings (for example the
  "stale after" threshold) are stored in Forge storage. Both stay inside
  Atlassian's infrastructure, scoped to the installation.
- ShipReady does not send data to any external server, does not use
  analytics or tracking, and does not sell or share personal data.

## Data retention and deletion

- Cached scores expire automatically within 10 minutes and are invalidated
  when issues change. Uninstalling the app removes its Forge storage.

## Contact

Questions about this policy: rsukmo981@gmail.com
