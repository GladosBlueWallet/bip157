import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bytesToHex, hexToBytes } from "../../src/bytes.ts";
import { decodeCFilter } from "../../src/wire/decode.ts";
import { encodeCFilter } from "../../src/wire/encode.ts";

type Case = {
  name: string;
  hex: string;
  filterType: number;
  blockHashInternalHex: string;
  filterHex: string;
};

const cases = JSON.parse(
  readFileSync(join(import.meta.dir, "../../testdata/wire/cfilter.json"), "utf8"),
) as Case[];

describe("cfilter", () => {
  test("encode rejects unsupported filter type", () => {
    const blockHash = hexToBytes(
      "43497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000",
    );
    expect(() =>
      encodeCFilter({ filterType: 1, blockHash, filterBytes: new Uint8Array() }),
    ).toThrow(/unsupported filter type 1/);
  });

  for (const c of cases) {
    test(`vector ${c.name}: encode matches gold hex and decode recovers it`, () => {
      const msg = {
        filterType: c.filterType,
        blockHash: hexToBytes(c.blockHashInternalHex),
        filterBytes: hexToBytes(c.filterHex),
      };
      // Encoder must produce the fixed on-wire bytes (not merely round-trip itself).
      expect(bytesToHex(encodeCFilter(msg))).toBe(c.hex);
      const decoded = decodeCFilter(hexToBytes(c.hex));
      expect(decoded.filterType).toBe(msg.filterType);
      expect(bytesToHex(decoded.blockHash)).toBe(c.blockHashInternalHex);
      expect(bytesToHex(decoded.filterBytes)).toBe(c.filterHex);
      expect(bytesToHex(encodeCFilter(decoded))).toBe(c.hex);
    });
  }
});
