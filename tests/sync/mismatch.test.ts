import { describe, expect, test } from "bun:test";
import { filterHash } from "../../src/headers/filter-header.ts";
import { deriveFilterHeaders } from "../../src/headers/derive.ts";
import { createFilterSync } from "../../src/sync/index.ts";
import { CF_CHECKPT_INTERVAL } from "../../src/wire/index.ts";

const hashAt = (height: number): Uint8Array => {
  const h = new Uint8Array(32);
  h[0] = height & 0xff;
  h[1] = (height >> 8) & 0xff;
  h[3] = 0xb7;
  return h;
};

const filterAt = (height: number): Uint8Array =>
  new Uint8Array([height & 0xff, 0xc3]);

function syncWithHeaders(tipHeight: number) {
  const filters = Array.from({ length: tipHeight + 1 }, (_, h) => filterAt(h));
  const filterHashes = filters.map(filterHash);
  const headers = deriveFilterHeaders(new Uint8Array(32), filterHashes);
  const sync = createFilterSync({ blockHashAt: hashAt });
  sync.push({
    type: "setTip",
    tip: { height: tipHeight, hash: hashAt(tipHeight) },
  });
  sync.push({ type: "start" });
  sync.push({
    type: "cfheaders",
    startHeight: 0,
    msg: {
      filterType: 0,
      stopHash: hashAt(tipHeight),
      previousFilterHeader: new Uint8Array(32),
      filterHashes,
    },
  });
  return { sync, filters, filterHashes, headers };
}

describe("createFilterSync mismatches and guards", () => {
  test("rejects tip.hash that does not match blockHashAt(tip.height)", () => {
    const sync = createFilterSync({ blockHashAt: hashAt });
    expect(() =>
      sync.push({
        type: "setTip",
        tip: { height: 0, hash: new Uint8Array(32).fill(0xff) },
      }),
    ).toThrow(/tip\.hash must equal blockHashAt/);
  });

  test("rejects invalid construction options", () => {
    expect(() =>
      createFilterSync({ blockHashAt: hashAt, filterType: 1 }),
    ).toThrow(/only the basic compact filter type/);
    expect(() =>
      createFilterSync({ blockHashAt: hashAt, filterBatchSize: 0 }),
    ).toThrow(/filterBatchSize must be a finite positive integer/);
    expect(() =>
      createFilterSync({ blockHashAt: hashAt, headerBatchSize: -1 }),
    ).toThrow(/headerBatchSize must be a finite positive integer/);
  });

  test("start without tip mismatches and further input is ignored", () => {
    const sync = createFilterSync({ blockHashAt: hashAt });
    const started = sync.push({ type: "start" });
    expect(started.events).toEqual([{ type: "mismatch", reason: "tip is not set" }]);
    expect(started.send).toEqual([]);

    const after = sync.push({
      type: "setTip",
      tip: { height: 0, hash: hashAt(0) },
    });
    expect(after).toEqual({ send: [], events: [] });
  });

  test("rejects checkpoints whose count or stop hash is wrong", () => {
    const tipHash = hashAt(CF_CHECKPT_INTERVAL);
    const sync = createFilterSync({ blockHashAt: hashAt });
    sync.push({
      type: "setTip",
      tip: { height: CF_CHECKPT_INTERVAL, hash: tipHash },
    });
    expect(sync.push({ type: "start" }).send[0]?.command).toBe("getcfcheckpt");

    const wrongStop = sync.push({
      type: "cfcheckpt",
      msg: {
        filterType: 0,
        stopHash: hashAt(0),
        filterHeaders: [new Uint8Array(32).fill(1)],
      },
    });
    expect(wrongStop.events).toEqual([
      { type: "mismatch", reason: "checkpoint stop hash does not match tip" },
    ]);

    const sync2 = createFilterSync({ blockHashAt: hashAt });
    sync2.push({
      type: "setTip",
      tip: { height: CF_CHECKPT_INTERVAL, hash: tipHash },
    });
    sync2.push({ type: "start" });
    const wrongCount = sync2.push({
      type: "cfcheckpt",
      msg: { filterType: 0, stopHash: tipHash, filterHeaders: [] },
    });
    expect(wrongCount.events).toEqual([
      {
        type: "mismatch",
        reason: "checkpoint count does not match tip height",
      },
    ]);
  });

  test("rejects unexpected cfheaders range, stop hash, length, and prev header", () => {
    const tipHeight = 2;
    const filters = [0, 1, 2].map(filterAt);
    const filterHashes = filters.map(filterHash);
    const sync = createFilterSync({ blockHashAt: hashAt });
    sync.push({
      type: "setTip",
      tip: { height: tipHeight, hash: hashAt(tipHeight) },
    });
    sync.push({ type: "start" });

    const wrongStart = createFilterSync({ blockHashAt: hashAt });
    wrongStart.push({
      type: "setTip",
      tip: { height: tipHeight, hash: hashAt(tipHeight) },
    });
    wrongStart.push({ type: "start" });
    expect(
      wrongStart.push({
        type: "cfheaders",
        startHeight: 1,
        msg: {
          filterType: 0,
          stopHash: hashAt(tipHeight),
          previousFilterHeader: new Uint8Array(32),
          filterHashes: filterHashes.slice(1),
        },
      }).events,
    ).toEqual([{ type: "mismatch", reason: "unexpected cfheaders range" }]);

    expect(
      sync.push({
        type: "cfheaders",
        startHeight: 0,
        msg: {
          filterType: 0,
          stopHash: hashAt(0),
          previousFilterHeader: new Uint8Array(32),
          filterHashes,
        },
      }).events,
    ).toEqual([
      {
        type: "mismatch",
        reason: "cfheaders stop hash does not match requested range",
      },
    ]);

    const syncLen = createFilterSync({ blockHashAt: hashAt });
    syncLen.push({
      type: "setTip",
      tip: { height: tipHeight, hash: hashAt(tipHeight) },
    });
    syncLen.push({ type: "start" });
    expect(
      syncLen.push({
        type: "cfheaders",
        startHeight: 0,
        msg: {
          filterType: 0,
          stopHash: hashAt(tipHeight),
          previousFilterHeader: new Uint8Array(32),
          filterHashes: filterHashes.slice(0, 2),
        },
      }).events,
    ).toEqual([
      {
        type: "mismatch",
        reason: "cfheaders length does not match requested range",
      },
    ]);

    const syncPrev = createFilterSync({ blockHashAt: hashAt });
    syncPrev.push({
      type: "setTip",
      tip: { height: 0, hash: hashAt(0) },
    });
    syncPrev.push({ type: "start" });
    expect(
      syncPrev.push({
        type: "cfheaders",
        startHeight: 0,
        msg: {
          filterType: 0,
          stopHash: hashAt(0),
          previousFilterHeader: new Uint8Array(32).fill(0xab),
          filterHashes: [filterHash(filterAt(0))],
        },
      }).events,
    ).toEqual([
      {
        type: "mismatch",
        reason: "cfheaders previous header does not match",
      },
    ]);
  });

  test("rejects derived headers that disagree with a checkpoint", () => {
    const tipHeight = CF_CHECKPT_INTERVAL;
    const filters = Array.from({ length: tipHeight + 1 }, (_, h) => filterAt(h));
    const filterHashes = filters.map(filterHash);
    const headers = deriveFilterHeaders(new Uint8Array(32), filterHashes);
    const wrongCheckpoint = new Uint8Array(32).fill(0x11);
    const sync = createFilterSync({
      blockHashAt: hashAt,
      headerBatchSize: tipHeight + 1,
    });

    sync.push({
      type: "setTip",
      tip: { height: tipHeight, hash: hashAt(tipHeight) },
    });
    sync.push({ type: "start" });
    sync.push({
      type: "cfcheckpt",
      msg: {
        filterType: 0,
        stopHash: hashAt(tipHeight),
        filterHeaders: [wrongCheckpoint],
      },
    });

    const mismatch = sync.push({
      type: "cfheaders",
      startHeight: 0,
      msg: {
        filterType: 0,
        stopHash: hashAt(tipHeight),
        previousFilterHeader: new Uint8Array(32),
        filterHashes,
      },
    });
    expect(mismatch.events).toEqual([
      {
        type: "mismatch",
        reason: "derived header does not match checkpoint",
        height: CF_CHECKPT_INTERVAL,
      },
    ]);
    // Sanity: the honest checkpoint would have been headers[interval].
    expect(headers[CF_CHECKPT_INTERVAL]).not.toEqual(wrongCheckpoint);
  });

  test("rejects compact filters that fail verification or arrive early", () => {
    const { sync, filters } = syncWithHeaders(0);

    const unknown = createFilterSync({ blockHashAt: hashAt });
    unknown.push({ type: "setTip", tip: { height: 0, hash: hashAt(0) } });
    expect(
      unknown.push({
        type: "cfilter",
        height: 0,
        msg: {
          filterType: 0,
          blockHash: hashAt(0),
          filterBytes: filters[0]!,
        },
      }).events,
    ).toEqual([
      {
        type: "mismatch",
        reason: "filter header is unknown",
        height: 0,
      },
    ]);

    const wrongBytes = sync.push({
      type: "cfilter",
      height: 0,
      msg: {
        filterType: 0,
        blockHash: hashAt(0),
        filterBytes: new Uint8Array([0xff]),
      },
    });
    expect(wrongBytes.events).toEqual([
      {
        type: "mismatch",
        reason: "compact filter does not match header",
        height: 0,
      },
    ]);
    // Halted: filter requests are ignored.
    expect(
      sync.push({ type: "requestFilters", fromHeight: 0, toHeight: 0 }),
    ).toEqual({ send: [], events: [] });

    const { sync: syncHash } = syncWithHeaders(0);
    expect(
      syncHash.push({
        type: "cfilter",
        height: 0,
        msg: {
          filterType: 0,
          blockHash: hashAt(9),
          filterBytes: filters[0]!,
        },
      }).events,
    ).toEqual([
      {
        type: "mismatch",
        reason: "cfilter block hash does not match height",
        height: 0,
      },
    ]);
  });

  test("rejects invalid filter ranges and unexpected filter types", () => {
    const { sync } = syncWithHeaders(2);

    expect(() =>
      sync.push({ type: "requestFilters", fromHeight: 2, toHeight: 1 }),
    ).toThrow(/invalid filter range/);
    expect(() =>
      sync.push({ type: "requestFilters", fromHeight: Number.NaN, toHeight: 0 }),
    ).toThrow(/invalid filter range/);

    expect(
      sync.push({ type: "requestFilters", fromHeight: 0, toHeight: 2 }).send,
    ).toHaveLength(1);

    const sync2 = syncWithHeaders(1).sync;
    expect(() =>
      sync2.push({ type: "requestFilters", fromHeight: 0, toHeight: 9 }),
    ).toThrow(/invalid filter range/);

    const sync3 = createFilterSync({ blockHashAt: hashAt });
    sync3.push({ type: "setTip", tip: { height: 0, hash: hashAt(0) } });
    sync3.push({ type: "start" });
    expect(
      sync3.push({
        type: "cfheaders",
        startHeight: 0,
        msg: {
          filterType: 1,
          stopHash: hashAt(0),
          previousFilterHeader: new Uint8Array(32),
          filterHashes: [filterHash(filterAt(0))],
        },
      }).events,
    ).toEqual([{ type: "mismatch", reason: "unexpected filter type" }]);
  });

  test("rejects start twice, tip changes after start, and filters before headers", () => {
    const sync = createFilterSync({ blockHashAt: hashAt });
    sync.push({ type: "setTip", tip: { height: 0, hash: hashAt(0) } });
    sync.push({ type: "start" });
    expect(() => sync.push({ type: "start" })).toThrow(/already started/);
    expect(() =>
      sync.push({ type: "setTip", tip: { height: 0, hash: hashAt(0) } }),
    ).toThrow(/cannot change tip after start/);
    expect(() =>
      sync.push({ type: "requestFilters", fromHeight: 0, toHeight: 0 }),
    ).toThrow(/filter header is unknown/);
  });

  test("rejects a second checkpoint message after checkpoints are stored", () => {
    const tipHeight = CF_CHECKPT_INTERVAL;
    const filters = Array.from({ length: tipHeight + 1 }, (_, h) => filterAt(h));
    const filterHashes = filters.map(filterHash);
    const headers = deriveFilterHeaders(new Uint8Array(32), filterHashes);
    const sync = createFilterSync({ blockHashAt: hashAt });
    sync.push({
      type: "setTip",
      tip: { height: tipHeight, hash: hashAt(tipHeight) },
    });
    sync.push({ type: "start" });
    sync.push({
      type: "cfcheckpt",
      msg: {
        filterType: 0,
        stopHash: hashAt(tipHeight),
        filterHeaders: [headers[tipHeight]!],
      },
    });
    const second = sync.push({
      type: "cfcheckpt",
      msg: {
        filterType: 0,
        stopHash: hashAt(tipHeight),
        filterHeaders: [headers[tipHeight]!],
      },
    });
    expect(second.events).toEqual([
      { type: "mismatch", reason: "unexpected cfcheckpt" },
    ]);
  });

  test("rejects a tip hash that is not 32 bytes", () => {
    const sync = createFilterSync({
      blockHashAt: () => new Uint8Array(31),
    });
    expect(() =>
      sync.push({
        type: "setTip",
        tip: { height: 0, hash: new Uint8Array(31) },
      }),
    ).toThrow(/must be 32 bytes/);
  });
});
