import { describe, expect, test } from "bun:test";
import { filterHash } from "../../src/headers/filter-header.ts";
import { bytesToHex, hexToBytes } from "../../src/bytes.ts";
import { deriveFilterHeaders } from "../../src/headers/derive.ts";
import {
  BIP157_SHORT_IDS,
  MAX_CFILTER_BYTES,
  MAX_GETCFHEADERS_RANGE,
  MAX_GETCFILTERS_RANGE,
  NODE_COMPACT_FILTERS,
  assertGetCFHeadersRange,
  assertGetCFiltersRange,
  decodeCFHeaders,
  decodeCFilter,
  encodeCFHeaders,
  encodeCFilter,
  encodeGetCFilters,
} from "../../src/index.ts";

describe("Bitcoin Core / BIP-157 interop", () => {
  test("NODE_COMPACT_FILTERS matches Core (1 << 6)", () => {
    expect(NODE_COMPACT_FILTERS).toBe(64);
  });

  test("BIP-324 short IDs match Core / bip324", () => {
    expect(BIP157_SHORT_IDS).toEqual({
      getcfilters: 22,
      cfilter: 23,
      getcfheaders: 24,
      cfheaders: 25,
      getcfcheckpt: 26,
      cfcheckpt: 27,
    });
  });

  test("Core disconnect bounds: stop - start must be < max size", () => {
    // Core disconnects when stopHeight - startHeight >= MAX_*_SIZE.
    // Inclusive batch of N blocks uses stop = start + N - 1.
    expect(() => assertGetCFiltersRange(0, MAX_GETCFILTERS_RANGE - 1)).not.toThrow();
    expect(() => assertGetCFiltersRange(0, MAX_GETCFILTERS_RANGE)).toThrow(
      /range too large/,
    );
    expect(() => assertGetCFiltersRange(100, 100 + MAX_GETCFILTERS_RANGE - 1)).not.toThrow();
    expect(() => assertGetCFiltersRange(100, 100 + MAX_GETCFILTERS_RANGE)).toThrow(
      /range too large/,
    );
    expect(() =>
      assertGetCFHeadersRange(0, MAX_GETCFHEADERS_RANGE - 1),
    ).not.toThrow();
    expect(() => assertGetCFHeadersRange(0, MAX_GETCFHEADERS_RANGE)).toThrow(
      /range too large/,
    );
    expect(() => assertGetCFiltersRange(5, 4)).toThrow(/stopHeight must be an integer/);
    expect(() => assertGetCFHeadersRange(-1, 0)).toThrow(/startHeight must be/);
  });

  test("cfheaders gold payload from BIP-158 genesis filter", () => {
    // Matches Bitcoin Core BlockFilter / msg_cfheaders layout.
    const stop = hexToBytes(
      "43497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000",
    );
    const prev = new Uint8Array(32);
    const filterBytes = hexToBytes("019dfca8");
    const filterHashBytes = filterHash(filterBytes);
    const expectedHex =
      "0043497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000" +
      "0000000000000000000000000000000000000000000000000000000000000000" +
      "01" +
      bytesToHex(filterHashBytes);

    const encoded = encodeCFHeaders({
      filterType: 0,
      stopHash: stop,
      previousFilterHeader: prev,
      filterHashes: [filterHashBytes],
    });
    expect(bytesToHex(encoded)).toBe(expectedHex);

    const decoded = decodeCFHeaders(encoded);
    const headers = deriveFilterHeaders(prev, decoded.filterHashes);
    // BIP-158 testnet-19 genesis basic header (internal order)
    expect(bytesToHex(headers[0]!)).toBe(
      "50b781aed7b7129012a6d20e2d040027937f3affaee573779908ebb779455821",
    );
  });

  test("cfilter rejects oversized filter bodies (MAX_PROTOCOL_MESSAGE_LENGTH)", () => {
    const blockHash = new Uint8Array(32);
    const huge = new Uint8Array(MAX_CFILTER_BYTES + 1);
    expect(() =>
      encodeCFilter({ filterType: 0, blockHash, filterBytes: huge }),
    ).toThrow(/exceeds max/);

    // CompactSize 4_000_001 = 0x3d0901 → fe 01 09 3d 00
    const lenPrefix = hexToBytes("fe01093d00");
    const bytes = new Uint8Array(1 + 32 + lenPrefix.length);
    bytes[0] = 0;
    bytes.set(lenPrefix, 33);
    expect(() => decodeCFilter(bytes)).toThrow(/exceeds max/);
  });

  test("getcfilters payload matches Core little-endian height layout", () => {
    const stop = hexToBytes(
      "43497fd7f826957108f4a30fd9cec3aeba79972084e90ead01ea330900000000",
    );
    const encoded = encodeGetCFilters({
      filterType: 0,
      startHeight: 0x01020304,
      stopHash: stop,
    });
    expect(bytesToHex(encoded.slice(0, 5))).toBe("0004030201");
    expect(bytesToHex(encoded.slice(5))).toBe(bytesToHex(stop));
  });
});
