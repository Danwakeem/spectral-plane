# T-0289 result

## Design

- **Flag:** `domains.list_all INTEGER NOT NULL DEFAULT 0` (migration `0034_domain_list_all.sql`, add-only). On the domain's row, not the space's: a person's own space has no `spaces` row, and the setting only means something where there is a domain. So a removed and reconnected domain starts off; a domain moved by joining two accounts is set off in the same statement that moves it (otherwise the survivor's pages would be listed without having asked).
- **Capability:** `setDomainListAll` (`{token, csrf, space?, listAll}`). It authorizes with `domainOwner`, the check `connectDomain` and `removeDomain` use: the person for their own space, an Admin of a shared space, a session with its form token, not held. The store's `UPDATE` reads the Admin condition again in the writing statement. Without a domain: `not_found`. `getDomain` (and the other domain answers) now return `listAll`. It is allowed for a claim in any state but `removing`; the app shows the switch only while live.
- **Route:** `POST /_api/domain/list-all`. No key, `/v1` route or MCP tool.
- **List:** `listSitePages(owner, limit, all)`. Off: the SQL is the one on main. On: `artifacts` of `owner`, `LEFT JOIN page_names` (same owner), joined to one link, `WHERE a.owner = ?1 AND servable(l, a)`, newest first, `LIMIT 100` (`SITE_LIST_LIMIT`, today's cap; no paging). `servable` is the rule the domain serves a page by address with: link not revoked, `visibility IS NULL`, owner and space creator not suspended. A named page uses its name's link; an unnamed one the oldest live link whose id is stored.
- **Viewer:** an unnamed page's card links to `/a/<linkId>`. Its picture is `/i/<linkId>/preview.jpg`, because the home's policy loads pictures only from `/i/` and `/_sdk/`; `viewSiteCardPreview` answers a link id there only while the flag is on. Such a miss counts as a guess for the rate limit (`LINK_PATH`).
- **App:** the switch and its line on the domain card while live. The card's two sentences that said only named pages appear now follow the flag.

## Acceptance criteria

1. Flag off: same SQL, same HTML for named cards. The existing home, card and picture tests pass unchanged (one `beforeAll` line in the view test now keeps a page's id); the new view test compares the home before turning on and after turning off byte for byte. Not compared against a build of main.
2. `app-domain.test.ts` (on and off, person and Admin), `workers/view/test/sites.test.mjs` (both kinds of link, each opens; off restores), `browser-test/domain-react.test.mjs` (switch on, saved across reload, off).
3. `sites.test.ts` "a domain that lists every public page" and `app-domain.test.ts`.
4. All pass, below.

## Threat model

| Point | Guard | Test |
| --- | --- | --- |
| Lists a page that is not public | one query limited by `a.owner` and `servable` | `sites.test.ts`: restricted, revoked (take-down, archive), moved, another owner's, house (no owner), a member's own page on a space's domain, space with public pages off; view test: the same by HTTP, and no card picture by their link id. Suspended owner: the domain is not live (existing test) |
| Wrong caller turns it on | `domainOwner`, plus the condition in the `UPDATE` | `app-domain.test.ts`: the new route is in `routes()`, so Contributor, Viewer, stranger (flag stays 0), signed out, key, founder key, wrong or missing form token and `Origin`, held session, no Cloudflare token; no `/v1` route or domain tool |
| Reveals more than by address | every listed page is served by its link already; off by default; the card says what On does | view test opens a listed link |
| Ids on the page | only the link id of an unnamed page | `sites.test.ts` asserts the entry's fields; view test asserts no artifact id or account |
| Forgery | `/_api/` rules as the siblings | as above |

## Checks

In a scratch clone. `npm run check`, `npm run lint:react`, `scripts/deploy-guard`, workers (84 files, 2082 tests) and smoke (56) at `6387841`: exit 0. At `4de4bdc` (a view test fix only): view (19 files, 532 tests), `domain-react.test.mjs` (1) and `sites.test.mjs` browser (1): exit 0. The first view run at `6387841` failed on the new test's expected list, which missed a second unnamed page. `scripts/work-check lint` run on this commit.

## Not done, or to know

- A page whose link predates stored link ids (migration `0009`) has no address to write: listed only if it has a short name.
- The **Short name** dialog still says a page appears on the domain's home once it is public and has a short name. True with the flag off; incomplete with it on. Not in the contract, so unchanged.
- No smoke step: production has no domain the smoke could use.
- The viewer of before this task would fail on an unnamed row (`name: null`). Only with the flag on, and only if the viewer alone were older than the API.
- No migration or deploy was run against production.
