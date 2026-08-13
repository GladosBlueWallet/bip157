import { describe, expect, test } from "bun:test";
import { filterHash } from "../../src/headers/filter-header.ts";
import { bytesToHex, equalBytes } from "../../src/bytes.ts";
import { deriveFilterHeaders } from "../../src/headers/derive.ts";
import {
  createFilterSync,
  encodeOutbound,
} from "../../src/sync/index.ts";
import {
  BIP157_SHORT_IDS,
  CF_CHECKPT_INTERVAL,
  decodeGetCFCheckpt,
  decodeGetCFHeaders,
  decodeGetCFilters,
} from "../../src/wire/index.ts";

const hashAt = (height: number): Uint8Array => {
  const h = new Uint8Array(32);
  h[0] = height & 0xff;
  h[1] = (height >> 8) & 0xff;
  h[2] = (height >> 16) & 0xff;
  h[3] = 0xa5;
  return h;
};

const filterAt = (height: number): Uint8Array =>
  new Uint8Array([height & 0xff, (height >> 8) & 0xff, 0x5a]);

describe("createFilterSync happy path", () => {
  test("syncs headers then accepts every matching compact filter", () => {
    const tipHeight = 2;
    const filters = [0, 1, 2].map(filterAt);
    const filterHashes = filters.map(filterHash);
    const headers = deriveFilterHeaders(new Uint8Array(32), filterHashes);
    const sync = createFilterSync({ blockHashAt: hashAt });

    expect(
      sync.push({ type: "setTip", tip: { height: tipHeight, hash: hashAt(tipHeight) } })
        .send,
    ).toEqual([]);

    const started = sync.push({ type: "start" });
    expect(started.send).toEqual([
      {
        command: "getcfheaders",
        msg: {
          filterType: 0,
          startHeight: 0,
          stopHash: hashAt(tipHeight),
        },
      },
    ]);

    const accepted = sync.push({
      type: "cfheaders",
      startHeight: 0,
      msg: {
        filterType: 0,
        stopHash: hashAt(tipHeight),
        previousFilterHeader: new Uint8Array(32),
        filterHashes,
      },
    });
    expect(accepted.events).toEqual([
      { type: "headersAccepted", fromHeight: 0, headers },
      { type: "idle" },
    ]);
    for (let height = 0; height <= tipHeight; height++) {
      expect(equalBytes(sync.getFilterHeader(height)!, headers[height]!)).toBe(
        true,
      );
    }

    const requested = sync.push({
      type: "requestFilters",
      fromHeight: 0,
      toHeight: tipHeight,
    });
    expect(requested.send).toEqual([
      {
        command: "getcfilters",
        msg: {
          filterType: 0,
          startHeight: 0,
          stopHash: hashAt(tipHeight),
        },
      },
    ]);

    for (let height = 0; height <= tipHeight; height++) {
      const filtered = sync.push({
        type: "cfilter",
        height,
        msg: {
          filterType: 0,
          blockHash: hashAt(height),
          filterBytes: filters[height]!,
        },
      });
      expect(filtered.events).toEqual([
        {
          type: "filterAccepted",
          height,
          blockHash: hashAt(height),
          filterBytes: filters[height]!,
        },
      ]);
      expect(filtered.send).toEqual([]);
    }
  });

  test("header requests end at the next checkpoint; suffix uses headerBatchSize", () => {
    const tipHeight = CF_CHECKPT_INTERVAL + 500;
    const filters = Array.from({ length: tipHeight + 1 }, (_, h) => filterAt(h));
    const filterHashes = filters.map(filterHash);
    const headers = deriveFilterHeaders(new Uint8Array(32), filterHashes);
    const sync = createFilterSync({
      blockHashAt: hashAt,
      headerBatchSize: 400,
    });

    sync.push({
      type: "setTip",
      tip: { height: tipHeight, hash: hashAt(tipHeight) },
    });

    const started = sync.push({ type: "start" });
    expect(started.send).toEqual([
      {
        command: "getcfcheckpt",
        msg: { filterType: 0, stopHash: hashAt(tipHeight) },
      },
    ]);

    const checkpointed = sync.push({
      type: "cfcheckpt",
      msg: {
        filterType: 0,
        stopHash: hashAt(tipHeight),
        filterHeaders: [headers[CF_CHECKPT_INTERVAL]!],
      },
    });
    expect(checkpointed.events).toEqual([
      {
        type: "checkpointAccepted",
        headers: [headers[CF_CHECKPT_INTERVAL]!],
      },
    ]);
    expect(checkpointed.send).toEqual([
      {
        command: "getcfheaders",
        msg: {
          filterType: 0,
          startHeight: 0,
          stopHash: hashAt(CF_CHECKPT_INTERVAL),
        },
      },
    ]);

    const first = sync.push({
      type: "cfheaders",
      startHeight: 0,
      msg: {
        filterType: 0,
        stopHash: hashAt(CF_CHECKPT_INTERVAL),
        previousFilterHeader: new Uint8Array(32),
        filterHashes: filterHashes.slice(0, CF_CHECKPT_INTERVAL + 1),
      },
    });
    expect(first.events).toEqual([
      {
        type: "headersAccepted",
        fromHeight: 0,
        headers: headers.slice(0, CF_CHECKPT_INTERVAL + 1),
      },
    ]);
    expect(sync.getFilterHeader(CF_CHECKPT_INTERVAL + 1)).toBeUndefined();
    expect(first.send).toEqual([
      {
        command: "getcfheaders",
        msg: {
          filterType: 0,
          startHeight: CF_CHECKPT_INTERVAL + 1,
          stopHash: hashAt(CF_CHECKPT_INTERVAL + 400),
        },
      },
    ]);

    const suffixBatches: Array<[number, number]> = [
      [CF_CHECKPT_INTERVAL + 1, CF_CHECKPT_INTERVAL + 400],
      [CF_CHECKPT_INTERVAL + 401, tipHeight],
    ];
    for (let i = 0; i < suffixBatches.length; i++) {
      const [from, to] = suffixBatches[i]!;
      const result = sync.push({
        type: "cfheaders",
        startHeight: from,
        msg: {
          filterType: 0,
          stopHash: hashAt(to),
          previousFilterHeader: headers[from - 1]!,
          filterHashes: filterHashes.slice(from, to + 1),
        },
      });
      expect(
        result.events.some(
          (e) =>
            e.type === "headersAccepted" &&
            e.fromHeight === from &&
            e.headers.length === to - from + 1,
        ),
      ).toBe(true);
      if (i < suffixBatches.length - 1) {
        const [, nextTo] = suffixBatches[i + 1]!;
        expect(result.send).toEqual([
          {
            command: "getcfheaders",
            msg: {
              filterType: 0,
              startHeight: to + 1,
              stopHash: hashAt(nextTo),
            },
          },
        ]);
      } else {
        expect(result.send).toEqual([]);
        expect(result.events).toContainEqual({ type: "idle" });
      }
    }
  });

  test("does not accept headers in an interval before that checkpoint matches", () => {
    const tipHeight = CF_CHECKPT_INTERVAL * 2;
    const filters = Array.from({ length: tipHeight + 1 }, (_, h) => filterAt(h));
    const filterHashes = filters.map(filterHash);
    const headers = deriveFilterHeaders(new Uint8Array(32), filterHashes);
    const sync = createFilterSync({ blockHashAt: hashAt });

    sync.push({
      type: "setTip",
      tip: { height: tipHeight, hash: hashAt(tipHeight) },
    });
    sync.push({ type: "start" });
    const checkpointed = sync.push({
      type: "cfcheckpt",
      msg: {
        filterType: 0,
        stopHash: hashAt(tipHeight),
        filterHeaders: [
          headers[CF_CHECKPT_INTERVAL]!,
          headers[CF_CHECKPT_INTERVAL * 2]!,
        ],
      },
    });
    expect(checkpointed.send[0]).toEqual({
      command: "getcfheaders",
      msg: {
        filterType: 0,
        startHeight: 0,
        stopHash: hashAt(CF_CHECKPT_INTERVAL),
      },
    });

    const first = sync.push({
      type: "cfheaders",
      startHeight: 0,
      msg: {
        filterType: 0,
        stopHash: hashAt(CF_CHECKPT_INTERVAL),
        previousFilterHeader: new Uint8Array(32),
        filterHashes: filterHashes.slice(0, CF_CHECKPT_INTERVAL + 1),
      },
    });
    expect(first.events).toEqual([
      {
        type: "headersAccepted",
        fromHeight: 0,
        headers: headers.slice(0, CF_CHECKPT_INTERVAL + 1),
      },
    ]);
    expect(sync.getFilterHeader(CF_CHECKPT_INTERVAL + 1)).toBeUndefined();
    expect(first.send).toEqual([
      {
        command: "getcfheaders",
        msg: {
          filterType: 0,
          startHeight: CF_CHECKPT_INTERVAL + 1,
          stopHash: hashAt(CF_CHECKPT_INTERVAL * 2),
        },
      },
    ]);
  });

  test("requestFilters splits into Core-legal batches", () => {
    const tipHeight = 5;
    const filters = Array.from({ length: tipHeight + 1 }, (_, h) => filterAt(h));
    const filterHashes = filters.map(filterHash);
    const sync = createFilterSync({
      blockHashAt: hashAt,
      filterBatchSize: 2,
    });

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

    const requested = sync.push({
      type: "requestFilters",
      fromHeight: 1,
      toHeight: tipHeight,
    });
    expect(requested.send).toEqual([
      {
        command: "getcfilters",
        msg: { filterType: 0, startHeight: 1, stopHash: hashAt(2) },
      },
      {
        command: "getcfilters",
        msg: { filterType: 0, startHeight: 3, stopHash: hashAt(4) },
      },
      {
        command: "getcfilters",
        msg: { filterType: 0, startHeight: 5, stopHash: hashAt(5) },
      },
    ]);
  });

  test("encodeOutbound payloads decode as the same outbound intents", () => {
    const tipHeight = 1;
    const sync = createFilterSync({ blockHashAt: hashAt });
    sync.push({
      type: "setTip",
      tip: { height: tipHeight, hash: hashAt(tipHeight) },
    });
    const started = sync.push({ type: "start" });
    const outbound = started.send[0]!;
    expect(outbound.command).toBe("getcfheaders");
    if (outbound.command !== "getcfheaders") {
      throw new Error("expected getcfheaders outbound");
    }
    const encoded = encodeOutbound(outbound);
    expect(encoded.shortId).toBe(BIP157_SHORT_IDS.getcfheaders);
    expect(decodeGetCFHeaders(encoded.payload)).toEqual(outbound.msg);

    // Checkpoint outbound path.
    const tall = createFilterSync({ blockHashAt: hashAt });
    tall.push({
      type: "setTip",
      tip: { height: CF_CHECKPT_INTERVAL, hash: hashAt(CF_CHECKPT_INTERVAL) },
    });
    const checkptOut = tall.push({ type: "start" }).send[0]!;
    const encodedCheckpt = encodeOutbound(checkptOut);
    expect(encodedCheckpt.shortId).toBe(BIP157_SHORT_IDS.getcfcheckpt);
    expect(decodeGetCFCheckpt(encodedCheckpt.payload)).toEqual(checkptOut.msg);

    // Filter request outbound path (after headers exist).
    const filters = [filterAt(0), filterAt(1)];
    const short = createFilterSync({ blockHashAt: hashAt });
    short.push({ type: "setTip", tip: { height: 1, hash: hashAt(1) } });
    short.push({ type: "start" });
    short.push({
      type: "cfheaders",
      startHeight: 0,
      msg: {
        filterType: 0,
        stopHash: hashAt(1),
        previousFilterHeader: new Uint8Array(32),
        filterHashes: filters.map(filterHash),
      },
    });
    const filterOut = short.push({
      type: "requestFilters",
      fromHeight: 0,
      toHeight: 1,
    }).send[0]!;
    expect(filterOut.command).toBe("getcfilters");
    if (filterOut.command !== "getcfilters") {
      throw new Error("expected getcfilters outbound");
    }
    const encodedFilters = encodeOutbound(filterOut);
    expect(encodedFilters.shortId).toBe(BIP157_SHORT_IDS.getcfilters);
    expect(decodeGetCFilters(encodedFilters.payload)).toEqual(filterOut.msg);
  });

  test("emitted headers and getters do not alias internal state", () => {
    const filter = filterAt(0);
    const sync = createFilterSync({ blockHashAt: hashAt });
    sync.push({ type: "setTip", tip: { height: 0, hash: hashAt(0) } });
    sync.push({ type: "start" });
    const accepted = sync.push({
      type: "cfheaders",
      startHeight: 0,
      msg: {
        filterType: 0,
        stopHash: hashAt(0),
        previousFilterHeader: new Uint8Array(32),
        filterHashes: [filterHash(filter)],
      },
    });

    const event = accepted.events.find((e) => e.type === "headersAccepted");
    if (event?.type !== "headersAccepted") throw new Error("missing event");
    const before = bytesToHex(sync.getFilterHeader(0)!);
    event.headers[0]!.fill(0xff);
    sync.getFilterHeader(0)!.fill(0xee);
    expect(bytesToHex(sync.getFilterHeader(0)!)).toBe(before);

    const filterBytes = filter.slice();
    const blockHash = hashAt(0);
    const filtered = sync.push({
      type: "cfilter",
      height: 0,
      msg: { filterType: 0, blockHash, filterBytes },
    });
    const filterEvent = filtered.events.find((e) => e.type === "filterAccepted");
    if (filterEvent?.type !== "filterAccepted") throw new Error("missing filter event");
    const filterHex = bytesToHex(filterEvent.filterBytes);
    const hashHex = bytesToHex(filterEvent.blockHash);
    filterBytes.fill(0xff);
    blockHash.fill(0xee);
    expect(bytesToHex(filterEvent.filterBytes)).toBe(filterHex);
    expect(bytesToHex(filterEvent.blockHash)).toBe(hashHex);
  });

  test("setTip copies the tip hash so later mutation cannot change outbound stopHash", () => {
    const hash = hashAt(CF_CHECKPT_INTERVAL);
    const sync = createFilterSync({ blockHashAt: hashAt });
    sync.push({
      type: "setTip",
      tip: { height: CF_CHECKPT_INTERVAL, hash },
    });
    hash.fill(0xff);
    const started = sync.push({ type: "start" });
    expect(started.send[0]).toEqual({
      command: "getcfcheckpt",
      msg: { filterType: 0, stopHash: hashAt(CF_CHECKPT_INTERVAL) },
    });
  });
});
