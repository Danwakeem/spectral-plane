---
model:
  opencode: claude-agent/opus
# The only rules the shared architect needs from us to be no looser than today's
# (scripts/agent-rules-check; T-0038). Without them it may edit "*.scratch/*" and write to Notion.
permissions:
  - action: edit
    resource: "*.scratch/*"
    effect: deny
opencode_permissions:
  - action: notion_*
    resource: "*"
    effect: deny
  - action: notion_notion-fetch
    resource: "*"
    effect: allow
  - action: notion_notion-search
    resource: "*"
    effect: allow
  - action: notion_notion-query-data-sources
    resource: "*"
    effect: allow
---
