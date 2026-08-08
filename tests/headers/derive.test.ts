import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { equalBytes, hexToBytes } from "../../src/bytes.ts";
import { deriveFilterHeaders } from "../../src/headers/derive.ts";
import {
  displayHashToInternal,
  filterHash,
} from "../../src/headers/filter-header.ts";
import { verifyFilterHeaderChain } from "../../src/headers/verify-cfilter.ts";

type Fixture = {
  height: number;
  filterHex: string;
  previousHeaderDisplay: string;
  headerDisplay: string;
};

const fixtures = JSON.parse(
  readFileSync(
    join(import.meta.dir, "../../testdata/headers/from-testnet-19.json"),
    "utf8",
  ),
) as Fixture[];

describe("deriveFilterHeaders", () => {
  for (const row of fixtures) {
    test(`derives header at height ${row.height}`, () => {
      const prevInternal = displayHashToInternal(
        hexToBytes(row.previousHeaderDisplay),
      );
      const expectedInternal = displayHashToInternal(
        hexToBytes(row.headerDisplay),
      );
      const filterBytes = hexToBytes(row.filterHex);
      const [derived] = deriveFilterHeaders(prevInternal, [
        filterHash(filterBytes),
      ]);
      expect(equalBytes(derived!, expectedInternal)).toBe(true);
    });
  }

  test("chains consecutive linked rows (heights 2 → 3)", () => {
    const row2 = fixtures.find((r) => r.height === 2)!;
    const row3 = fixtures.find((r) => r.height === 3)!;
    expect(row3.previousHeaderDisplay).toBe(row2.headerDisplay);

    const prevInternal = displayHashToInternal(
      hexToBytes(row2.previousHeaderDisplay),
    );
    const expected = [
      displayHashToInternal(hexToBytes(row2.headerDisplay)),
      displayHashToInternal(hexToBytes(row3.headerDisplay)),
    ];
    const filterHashes = [row2, row3].map((r) =>
      filterHash(hexToBytes(r.filterHex)),
    );
    const derived = deriveFilterHeaders(prevInternal, filterHashes);
    expect(derived.length).toBe(2);
    expect(equalBytes(derived[0]!, expected[0]!)).toBe(true);
    expect(equalBytes(derived[1]!, expected[1]!)).toBe(true);
  });

  test("verifyFilterHeaderChain accepts full chain and tip", () => {
    const row2 = fixtures.find((r) => r.height === 2)!;
    const row3 = fixtures.find((r) => r.height === 3)!;
    const prevInternal = displayHashToInternal(
      hexToBytes(row2.previousHeaderDisplay),
    );
    const expectedHeaders = [row2, row3].map((r) =>
      displayHashToInternal(hexToBytes(r.headerDisplay)),
    );
    const filterHashes = [row2, row3].map((r) =>
      filterHash(hexToBytes(r.filterHex)),
    );

    expect(
      verifyFilterHeaderChain({
        prevHeader: prevInternal,
        filterHashes,
        expectedHeaders,
      }),
    ).toBe(true);
    expect(
      verifyFilterHeaderChain({
        prevHeader: prevInternal,
        filterHashes,
        expectedTipHeader: expectedHeaders[1],
      }),
    ).toBe(true);
  });

  test("verifyFilterHeaderChain rejects wrong tip", () => {
    const row = fixtures[0]!;
    const prevInternal = displayHashToInternal(
      hexToBytes(row.previousHeaderDisplay),
    );
    const filterHashes = [filterHash(hexToBytes(row.filterHex))];
    const wrongTip = new Uint8Array(32);

    expect(
      verifyFilterHeaderChain({
        prevHeader: prevInternal,
        filterHashes,
        expectedTipHeader: wrongTip,
      }),
    ).toBe(false);
  });

  test("verifyFilterHeaderChain rejects length mismatch and empty tip check", () => {
    const row = fixtures[0]!;
    const prevInternal = displayHashToInternal(
      hexToBytes(row.previousHeaderDisplay),
    );
    const header = displayHashToInternal(hexToBytes(row.headerDisplay));
    const filterHashes = [filterHash(hexToBytes(row.filterHex))];

    expect(
      verifyFilterHeaderChain({
        prevHeader: prevInternal,
        filterHashes,
        expectedHeaders: [header, header],
      }),
    ).toBe(false);
    expect(
      verifyFilterHeaderChain({
        prevHeader: prevInternal,
        filterHashes: [],
        expectedTipHeader: header,
      }),
    ).toBe(false);
  });

  test("deriveFilterHeaders returns empty for empty input", () => {
    expect(deriveFilterHeaders(new Uint8Array(32), [])).toEqual([]);
  });
});
