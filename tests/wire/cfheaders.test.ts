import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bytesToHex, hexToBytes } from "../../src/bytes.ts";
import { decodeCFHeaders } from "../../src/wire/decode.ts";
import { encodeCFHeaders } from "../../src/wire/encode.ts";

type Case = {
  name: string;
  hex: string;
  filterType: number;
  stopHashInternalHex: string;
  previousFilterHeaderInternalHex: string;
  filterHashesInternalHex: string[];
};

const cases = JSON.parse(
  readFileSync(join(import.meta.dir, "../../testdata/wire/cfheaders.json"), "utf8"),
) as Case[];

describe("cfheaders", () => {
  test("encode rejects unsupported filter type and oversized hash lists", () => {
    const stopHash = hexToBytes(
      "43497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000",
    );
    const previousFilterHeader = new Uint8Array(32);
    expect(() =>
      encodeCFHeaders({
        filterType: 1,
        stopHash,
        previousFilterHeader,
        filterHashes: [],
      }),
    ).toThrow(/unsupported filter type 1/);
    expect(() =>
      encodeCFHeaders({
        filterType: 0,
        stopHash,
        previousFilterHeader,
        filterHashes: Array.from({ length: 2001 }, () => new Uint8Array(32)),
      }),
    ).toThrow(/exceeds max/);
  });

  for (const c of cases) {
    test(`vector ${c.name}: encode matches gold hex and decode recovers it`, () => {
      const msg = {
        filterType: c.filterType,
        stopHash: hexToBytes(c.stopHashInternalHex),
        previousFilterHeader: hexToBytes(c.previousFilterHeaderInternalHex),
        filterHashes: c.filterHashesInternalHex.map(hexToBytes),
      };
      expect(bytesToHex(encodeCFHeaders(msg))).toBe(c.hex);
      const decoded = decodeCFHeaders(hexToBytes(c.hex));
      expect(decoded.filterType).toBe(msg.filterType);
      expect(bytesToHex(decoded.stopHash)).toBe(c.stopHashInternalHex);
      expect(bytesToHex(decoded.previousFilterHeader)).toBe(
        c.previousFilterHeaderInternalHex,
      );
      expect(decoded.filterHashes.map(bytesToHex)).toEqual(c.filterHashesInternalHex);
      expect(bytesToHex(encodeCFHeaders(decoded))).toBe(c.hex);
    });
  }
});
