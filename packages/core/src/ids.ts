const CROCKFORD = "0123456789abcdefghjkmnpqrstvwxyz";

/** 130 random bits as 26 lowercase Crockford base32 characters (R-0003 §1.4). */
export function newLinkId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(26));
  // 256 is a multiple of 32, so masking keeps each character uniform.
  return Array.from(bytes, (b) => CROCKFORD[b & 31]).join("");
}

/** Time-ordered artifact id. Internal only; never part of a public link. */
export function uuidv7(now: Date): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let ms = now.getTime();
  for (let i = 5; i >= 0; i--) {
    bytes[i] = ms % 256;
    ms = Math.floor(ms / 256);
  }
  bytes[6] = 0x70 | (bytes[6]! & 0x0f);
  bytes[8] = 0x80 | (bytes[8]! & 0x3f);
  const hex = toHex(bytes);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource)));
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
