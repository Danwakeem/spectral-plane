# T-0170 result

Done by the executive (a two-line pin; no worker).

- `.nvmrc` is `26.15.1`; `package.json` `engines.node` is `>=26.15.1 <27`.
- Exposure before the change, as judged on 2026-12-18: Node.js runs only in CI, deploys and on developer machines, never in production (the product runs on Cloudflare Workers). In CI it parses the project's own files, npm and Cloudflare API answers, so no outside party chooses the JSON it parses. The pin is cheap insurance, not a response to an open hole.
- Not verified: whether Cloudflare's workerd carried the same V8 bug. The advisory does not name it, and Cloudflare patches that runtime itself.
- Evidence for the acceptance criteria is the pull request's CI log and the deploy after the merge.
