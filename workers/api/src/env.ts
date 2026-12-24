export interface Env {
  DB: D1Database;
  ARTIFACTS: R2Bucket;
  /**
   * Worker secret: JSON object of publish-key label -> SHA-256 hex of the key. The old way; `authenticate`
   * also reads secrets named KEY_E2E, KEY_FOUNDER and KEY_AGENT_… from `env` by name (R-0009).
   */
  PUBLISH_KEY_HASHES?: string;
  /** Artifact origin, the viewer's `ARTIFACT_ORIGIN` (`deploy-guard` holds the two equal). */
  VIEW_BASE: string;
  /** The app's origin, https://app.speck.page: the host the sign-in pages answer on. Unset: there are none. */
  APP_ORIGIN?: string;
  /** The Worker's own workers.dev origin, the other host it answers on (`isOwnHost`). */
  API_ORIGIN?: string;
  /** Local runs and tests only: further host names to answer on, comma-separated. Never set in production. */
  DEV_HOSTS?: string;
  /** The OAuth App's client id (public by design). */
  GITHUB_CLIENT_ID?: string;
  /** Worker secret: the OAuth App's client secret. Unset: sign-in answers "not set up". */
  GITHUB_CLIENT_SECRET?: string;
  /** Google's OAuth client id (public by design). Unset: Google sign-in answers "not set up". */
  GOOGLE_CLIENT_ID?: string;
  /** Worker secret: Google's OAuth client secret. Unset: Google sign-in answers "not set up". */
  GOOGLE_CLIENT_SECRET?: string;
  /** For tests only: stand-ins for Google's authorization, token and key addresses. Never set in production. */
  GOOGLE_AUTHORIZE_URL?: string;
  GOOGLE_TOKEN_URL?: string;
  GOOGLE_KEYS_URL?: string;
  /** Worker secret: the key of the hash kept of a verified address (R-0012). Unset: sign-in works and keeps no hash. */
  EMAIL_MATCH_KEY?: string;
  /** GitHub's number for the founder (public). Names the house account; see workers/api/README.md. */
  HOUSE_GITHUB_ID?: string;
  /** For tests only: stand-ins for https://github.com and https://api.github.com. Never set in production. */
  GITHUB_WEB_URL?: string;
  GITHUB_API_URL?: string;
  /** The rate limits (T-0238), Workers Rate Limiting bindings; numbers in packages/core/src/rate-limit.ts. Absent: that limit is off. */
  LIMIT_KEY_BURST?: RateLimit;
  LIMIT_KEY_SUSTAINED?: RateLimit;
  LIMIT_SESSION_BURST?: RateLimit;
  LIMIT_SESSION_SUSTAINED?: RateLimit;
  LIMIT_GUESS?: RateLimit;
  LIMIT_SIGN_IN?: RateLimit;
  /** The library's KV namespace for grants and tokens (R-0011). */
  OAUTH_KV?: KVNamespace;
  /** Cloudflare Images (Free plan). Used only while `IMAGE_SHRINK` (src/images.ts) is on, which it is; absent or failing, pictures are stored as sent. */
  IMAGES?: ImagesBinding;
  /** Browser Run (T-0110): takes the screenshot of a published page, after the answer. Absent in a test or local run without a stand-in: no screenshot is taken. */
  BROWSER?: BrowserRun;
  /** Workers AI (T-0257): called only by src/model.ts, under MODEL_CAP. Tests set the stand-in; absent, no call is made. */
  AI?: Ai;
  /** The in-app assistant's chats (T-0263): one object per chat, reached only through src/agent.ts. */
  AGENT_CHAT?: DurableObjectNamespace<import("./agent-chat").AgentChat>;
  /** The built React app (Static Assets, workers/api/app-dist). Reached only through app-react.ts; absent in a test that builds none. */
  ASSETS?: Fetcher;
  /** A space's own domain (T-0260). Worker secret: an API token for the zone's custom hostnames only. Unset: domains are not available. */
  CF_HOSTNAMES_TOKEN?: string;
  /** The `speck.page` zone's id (public). Unset: domains are not available. */
  CF_ZONE_ID?: string;
  /** For tests only: a stand-in for the two outside hosts. A function, so no variable or secret can set it. */
  DOMAIN_FETCH?: (url: string, init: RequestInit) => Promise<Response>;
  /** Which deployed version is running; /healthz reports its id. */
  CF_VERSION_METADATA?: WorkerVersionMetadata;
}
