import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bytesToHex, hexToBytes } from "../../src/bytes.ts";
import { decodeGetCFHeaders } from "../../src/wire/decode.ts";
import { encodeGetCFHeaders } from "../../src/wire/encode.ts";

type Case = {
  name: string;
  hex: string;
  filterType: number;
  startHeight: number;
  stopHashInternalHex: string;
};

const cases = JSON.parse(
  readFileSync(join(import.meta.dir, "../../testdata/wire/getcfheaders.json"), "utf8"),
) as Case[];

describe("getcfheaders", () => {
  test("encode rejects unsupported filter type and bad heights", () => {
    const stopHash = hexToBytes(
      "43497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000",
    );
    expect(() =>
      encodeGetCFHeaders({ filterType: 1, startHeight: 0, stopHash }),
    ).toThrow(/unsupported filter type 1/);
    expect(() =>
      encodeGetCFHeaders({ filterType: 0, startHeight: 1.5, stopHash }),
    ).toThrow(/startHeight out of range/);
  });

  for (const c of cases) {
    test(`vector ${c.name}: encode matches gold hex and decode recovers it`, () => {
      const msg = {
        filterType: c.filterType,
        startHeight: c.startHeight,
        stopHash: hexToBytes(c.stopHashInternalHex),
      };
      expect(bytesToHex(encodeGetCFHeaders(msg))).toBe(c.hex);
      const decoded = decodeGetCFHeaders(hexToBytes(c.hex));
      expect(decoded.filterType).toBe(msg.filterType);
      expect(decoded.startHeight).toBe(msg.startHeight);
      expect(bytesToHex(decoded.stopHash)).toBe(c.stopHashInternalHex);
    });
  }
});
