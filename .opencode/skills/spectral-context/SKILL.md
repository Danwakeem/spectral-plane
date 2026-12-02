---
name: Spectral context
description: Retrieve Spectral Plane architectural/organizational principles (AP records) and product context from Notion. Use when you need an AP that your task contract does not quote, or the product vision.
---

# Retrieving Spectral Plane context

Notion is the temporary canonical store (AP-020). It is reached through the `notion` MCP server in Code Mode.

## AP records

The AP database's data source is `collection://42a10473-5d7f-8182-83c7-000b2ac3bd0d`. Fetching the database or a page that embeds a view does **not** return the records. Query them:

```js
const q = await tools.notion["notion-query-data-sources"]({ data: {
  data_source_urls: ["collection://42a10473-5d7f-8182-83c7-000b2ac3bd0d"],
  query: 'SELECT url, "AP ID", "Name" FROM "collection://42a10473-5d7f-8182-83c7-000b2ac3bd0d" ORDER BY "AP ID"'
}});
```

Then fetch only the records you need (`tools.notion["notion-fetch"]({ id: url })`) and read the `<content>` section. Fetch in parallel with `Promise.allSettled`.

- AP-001–AP-017: architecture principles and decisions.
- AP-018–AP-025: autonomous organization and governance.

## Product context

- **Product constitution (accepted 2026-12-02; read this first for product intent):** https://app.notion.com/p/42a104735d7f81ae9cd4ef2250c188e7. The first product objective is INIT-003, "publish, view, revise across agents".
- Project home: https://app.notion.com/p/428104735d7f80db87d3dc6713335a09
- Original product brief ("Spectral plane"): https://app.notion.com/p/426104735d7f80e0ab59fdac367ef105. Later interview decisions (the APs) take precedence.
- Bootstrap and research backlog: https://app.notion.com/p/42a104735d7f811eb41ddad5cae9f7e1

Only the executive writes to Notion. Other agents put proposals in their `result.md`.
