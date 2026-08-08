import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bytesToHex, hexToBytes } from "../../src/bytes.ts";
import { decodeCFCheckpt } from "../../src/wire/decode.ts";
import { encodeCFCheckpt } from "../../src/wire/encode.ts";

type Case = {
  name: string;
  hex: string;
  filterType: number;
  stopHashInternalHex: string;
  filterHeadersInternalHex: string[];
};

const cases = JSON.parse(
  readFileSync(join(import.meta.dir, "../../testdata/wire/cfcheckpt.json"), "utf8"),
) as Case[];

describe("cfcheckpt", () => {
  test("encode rejects unsupported filter type", () => {
    const stopHash = hexToBytes(
      "43497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000",
    );
    expect(() =>
      encodeCFCheckpt({ filterType: 1, stopHash, filterHeaders: [] }),
    ).toThrow(/unsupported filter type 1/);
  });

  for (const c of cases) {
    test(`vector ${c.name}: encode matches gold hex and decode recovers it`, () => {
      const msg = {
        filterType: c.filterType,
        stopHash: hexToBytes(c.stopHashInternalHex),
        filterHeaders: c.filterHeadersInternalHex.map(hexToBytes),
      };
      expect(bytesToHex(encodeCFCheckpt(msg))).toBe(c.hex);
      const decoded = decodeCFCheckpt(hexToBytes(c.hex));
      expect(decoded.filterType).toBe(msg.filterType);
      expect(bytesToHex(decoded.stopHash)).toBe(c.stopHashInternalHex);
      expect(decoded.filterHeaders.map(bytesToHex)).toEqual(c.filterHeadersInternalHex);
      expect(bytesToHex(encodeCFCheckpt(decoded))).toBe(c.hex);
    });
  }
});
