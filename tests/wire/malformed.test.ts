import { describe, expect, test } from "bun:test";
import { concatBytes, hexToBytes } from "../../src/bytes.ts";
import {
  decodeCFCheckpt,
  decodeCFHeaders,
  decodeCFilter,
  decodeGetCFCheckpt,
  decodeGetCFHeaders,
  decodeGetCFilters,
} from "../../src/wire/decode.ts";

describe("malformed wire messages", () => {
  test("getcfilters rejects trailing byte", () => {
    const valid = hexToBytes(
      "000000000043497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000",
    );
    const trailing = concatBytes(valid, new Uint8Array([0x00]));
    expect(() => decodeGetCFilters(trailing)).toThrow(/length 38, expected 37/);
  });

  test("getcfilters rejects truncated stop hash", () => {
    const truncated = hexToBytes("0000000000");
    expect(() => decodeGetCFilters(truncated)).toThrow(/length 5, expected 37/);
  });

  test("cfilter rejects truncated block hash", () => {
    expect(() => decodeCFilter(new Uint8Array(33))).toThrow(/truncated/);
  });

  test("cfilter rejects trailing byte after filter payload", () => {
    const valid = hexToBytes(
      "0043497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea33090000000004019dfca8",
    );
    const trailing = concatBytes(valid, new Uint8Array([0x00]));
    expect(() => decodeCFilter(trailing)).toThrow(/length mismatch or trailing bytes/);
  });

  test("getcfheaders rejects trailing byte", () => {
    const valid = hexToBytes(
      "000000000043497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000",
    );
    const trailing = concatBytes(valid, new Uint8Array([0x00]));
    expect(() => decodeGetCFHeaders(trailing)).toThrow(/length 38, expected 37/);
  });

  test("getcfcheckpt rejects trailing byte", () => {
    const valid = hexToBytes(
      "0043497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000",
    );
    const trailing = concatBytes(valid, new Uint8Array([0x00]));
    expect(() => decodeGetCFCheckpt(trailing)).toThrow(/length 34, expected 33/);
  });

  test("cfheaders rejects trailing byte after hash vector", () => {
    const valid = hexToBytes(
      "0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000010100000000000000000000000000000000000000000000000000000000000000",
    );
    const trailing = concatBytes(valid, new Uint8Array([0x00]));
    expect(() => decodeCFHeaders(trailing)).toThrow(/length mismatch or trailing bytes/);
  });

  test("cfcheckpt rejects trailing byte after header vector", () => {
    const valid = hexToBytes(
      "000000000000000000000000000000000000000000000000000000000000000000010100000000000000000000000000000000000000000000000000000000000000",
    );
    const trailing = concatBytes(valid, new Uint8Array([0x00]));
    expect(() => decodeCFCheckpt(trailing)).toThrow(/length mismatch or trailing bytes/);
  });

  test("all decoders reject unsupported filter types", () => {
    const getcfilters = hexToBytes(
      "000000000043497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000",
    );
    const cfilter = hexToBytes(
      "0043497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea33090000000004019dfca8",
    );
    const getcfcheckpt = hexToBytes(
      "0043497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000",
    );
    const cfheaders = hexToBytes(
      "0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000010100000000000000000000000000000000000000000000000000000000000000",
    );
    const cfcheckpt = hexToBytes(
      "000000000000000000000000000000000000000000000000000000000000000000010100000000000000000000000000000000000000000000000000000000000000",
    );
    const cases: Array<[Uint8Array, (bytes: Uint8Array) => unknown]> = [
      [getcfilters, decodeGetCFilters],
      [getcfilters, decodeGetCFHeaders],
      [cfilter, decodeCFilter],
      [getcfcheckpt, decodeGetCFCheckpt],
      [cfheaders, decodeCFHeaders],
      [cfcheckpt, decodeCFCheckpt],
    ];
    for (const [valid, decode] of cases) {
      const nonBasic = valid.slice();
      nonBasic[0] = 0x01;
      expect(() => decode(nonBasic)).toThrow(/unsupported filter type 1/);
      expect(() => decode(valid)).not.toThrow();
    }
  });

  test("cfilter rejects non-canonical CompactSize encoding", () => {
    const blockHash = hexToBytes(
      "43497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000",
    );
    const filterBytes = hexToBytes("019dfca8");
    const nonCanonicalLen = hexToBytes("fd0400");
    const bytes = concatBytes(
      new Uint8Array([0x00]),
      blockHash,
      nonCanonicalLen,
      filterBytes,
    );
    expect(() => decodeCFilter(bytes)).toThrow(/non-canonical CompactSize encoding/);
  });
});
