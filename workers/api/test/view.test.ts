// The core's view capability: a link id is checked before storage is touched.
import { newLinkId, sha256Hex, viewArtifact, type ArtifactStore } from "@spectral/core";
import { describe, expect, it } from "vitest";

function recording() {
  const asked: string[] = [];
  const store = {
    async readLinked(linkHash: string) {
      asked.push(linkHash);
      return new Uint8Array([60]);
    },
  } as unknown as ArtifactStore;
  return { asked, store };
}

describe("viewArtifact", () => {
  it("accepts every id newLinkId mints and looks it up by hash only", async () => {
    const { asked, store } = recording();
    for (let i = 0; i < 500; i++) {
      const linkId = newLinkId();
      expect((await viewArtifact({ linkId }, { store })).ok).toBe(true);
      expect(asked.at(-1)).toBe(await sha256Hex(linkId));
    }
  });

  const a = "a".repeat(25);
  it.each([undefined, null, 1, "", a, `${a}aa`, "A".repeat(26), `${a}i`, `${a}l`, `${a}o`, `${a}u`, `${a}a\n`])(
    "answers %j as not found without reading storage",
    async (linkId) => {
      const { asked, store } = recording();
      expect(await viewArtifact({ linkId }, { store })).toMatchObject({ ok: false, error: { code: "not_found" } });
      expect(asked).toEqual([]);
    },
  );
});
