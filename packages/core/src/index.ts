// Capability core (AP-009): the only place that validates input and authorizes callers.
// No transport types here; HTTP and MCP are adapters.
export { authenticate, same, type AgentPrincipal, type KeyPath, type TokenLookup } from "./auth";
export {
  addImage,
  addPreviewImage,
  createAccount,
  createAccountKey,
  revokeAccountKey,
  suspendAccount,
  restoreAccount,
  signIn,
  readSession,
  readFormSession,
  signOut,
  listMyPages,
  listMyKeys,
  makeMyKey,
  revokeMyKey,
  listMyAgents,
  revokeMyAgent,
  mayAllowAgent,
  MAX_ALLOWED_AGENTS,
  AGENT_NAME_MAX,
  takeDownMyPage,
  putBackMyPage,
  MY_PAGES_PER_PAGE,
  SESSION_SECONDS,
  ACCOUNT_LIMITS,
  MAX_ACCOUNT_KEYS,
  getArtifact,
  listArtifacts,
  publishArtifact,
  putBackArtifact,
  readArtifact,
  readState,
  reviseArtifact,
  setState,
  takeDownArtifact,
  viewArtifact,
  viewImage,
  viewState,
  whoami,
  writeState,
  MAX_GUEST_CHANGES_PER_DAY,
  MAX_STATE_BODY_BYTES,
  NO_SUCH_LINK,
  DEFAULT_LIST_LIMIT,
  MAX_LIST_LIMIT,
  MAX_HTML_BYTES,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_SIDE,
  MAX_IMAGE_UPLOAD_BYTES,
  MAX_LISTED_VERSIONS,
  MAX_STATE_CHANGES,
  MAX_STATE_KEY_LENGTH,
  MAX_STATE_SLOTS,
  MAX_STATE_VALUE_BYTES,
  MAX_TITLE_CODE_POINTS,
} from "./capabilities";
export type * from "./capabilities";
export { SDK_VERSIONS } from "./sdk";
export { imageAddress, IMAGE_FETCH_TIMEOUT_MS, MAX_IMAGE_ADDRESS_LENGTH, MAX_IMAGE_REDIRECTS } from "./image-address";
export { LOOK_LINK, LOOK_PATH, LOOK_VERSIONS, LOOK_WORDS, LOOK_WORDS_FETCH } from "./look";
export { SHARE_METADATA_EXAMPLE } from "./share-metadata";
export { STATE_PAGE_EXAMPLE } from "./state-example";
export { sha256Hex, newLinkId, uuidv7 } from "./ids";
export type * from "./store";
