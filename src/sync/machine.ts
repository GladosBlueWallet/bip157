import {
  CF_CHECKPT_INTERVAL,
  FILTER_TYPE_BASIC,
  MAX_GETCFHEADERS_RANGE,
  MAX_GETCFILTERS_RANGE,
} from "../wire/constants.ts";
import {
  assertGetCFHeadersRange,
  assertGetCFiltersRange,
} from "../wire/range.ts";
import { requireHash32 } from "../wire/hash256.ts";
import { equalBytes } from "../bytes.ts";
import { deriveFilterHeaders } from "../headers/derive.ts";
import { verifyCFilterAgainstHeader } from "../headers/verify-cfilter.ts";
import type {
  BlockHeaderTip,
  FilterSync,
  FilterSyncOptions,
  SyncInput,
  SyncOutput,
} from "./types.ts";

export function createFilterSync(options: FilterSyncOptions): FilterSync {
  const filterType = options.filterType ?? FILTER_TYPE_BASIC;
  if (filterType !== FILTER_TYPE_BASIC)
    throw new Error("only the basic compact filter type is supported");
  const batchSize = (
    value: number | undefined,
    maximum: number,
    name: string,
  ): number => {
    if (
      value !== undefined &&
      (!Number.isFinite(value) || !Number.isInteger(value) || value < 1)
    )
      throw new Error(`${name} must be a finite positive integer`);
    return Math.min(value ?? maximum, maximum);
  };
  const headerBatchSize = batchSize(
    options.headerBatchSize,
    MAX_GETCFHEADERS_RANGE,
    "headerBatchSize",
  );
  const filterBatchSize = batchSize(
    options.filterBatchSize,
    MAX_GETCFILTERS_RANGE,
    "filterBatchSize",
  );
  const headersByHeight = new Map<number, Uint8Array>();
  const checkpoints = new Map<number, Uint8Array>();
  let tip: BlockHeaderTip | undefined;
  let nextHeaderHeight: number | undefined;
  let started = false;
  let halted = false;

  const output = (): SyncOutput => ({ send: [], events: [] });
  const mismatch = (
    result: SyncOutput,
    reason: string,
    height?: number,
  ): SyncOutput => {
    halted = true;
    result.events.push({ type: "mismatch", reason, ...(height === undefined ? {} : { height }) });
    return result;
  };
  const hashAtHeight = (height: number): Uint8Array => {
    const hash = options.blockHashAt(height);
    requireHash32(hash, "blockHashAt");
    return hash.slice();
  };
  const lastCheckpointHeight = (): number =>
    Math.floor(tip!.height / CF_CHECKPT_INTERVAL) * CF_CHECKPT_INTERVAL;
  const headerStop = (startHeight: number): number => {
    const lastCheckpoint = lastCheckpointHeight();
    if (
      lastCheckpoint >= CF_CHECKPT_INTERVAL &&
      startHeight <= lastCheckpoint
    ) {
      return (
        (Math.floor(startHeight / CF_CHECKPT_INTERVAL) + 1) *
        CF_CHECKPT_INTERVAL
      );
    }
    return Math.min(startHeight + headerBatchSize - 1, tip!.height);
  };
  const requestHeaders = (result: SyncOutput, startHeight: number): void => {
    const stop = headerStop(startHeight);
    assertGetCFHeadersRange(startHeight, stop);
    result.send.push({
      command: "getcfheaders",
      msg: {
        filterType,
        startHeight,
        stopHash: hashAtHeight(stop),
      },
    });
  };

  return {
    push(input: SyncInput): SyncOutput {
      const result = output();
      if (halted) return result;

      if (input.type === "setTip") {
        if (started) throw new Error("cannot change tip after start");
        if (input.tip.height < 0 || !Number.isInteger(input.tip.height)) {
          throw new Error("tip.height must be a non-negative integer");
        }
        requireHash32(input.tip.hash, "tip.hash");
        if (!equalBytes(input.tip.hash, hashAtHeight(input.tip.height))) {
          throw new Error("tip.hash must equal blockHashAt(tip.height)");
        }
        tip = { height: input.tip.height, hash: input.tip.hash.slice() };
        return result;
      }

      if (input.type === "start") {
        if (started) throw new Error("sync already started");
        if (tip === undefined) return mismatch(result, "tip is not set");
        started = true;
        if (tip.height >= CF_CHECKPT_INTERVAL) {
          result.send.push({
            command: "getcfcheckpt",
            msg: { filterType, stopHash: tip.hash.slice() },
          });
        } else {
          nextHeaderHeight = 0;
          requestHeaders(result, nextHeaderHeight);
        }
        return result;
      }

      if (input.type === "cfcheckpt") {
        if (tip === undefined) return mismatch(result, "tip is not set");
        if (!started || checkpoints.size > 0 || nextHeaderHeight !== undefined)
          return mismatch(result, "unexpected cfcheckpt");
        if (input.msg.filterType !== filterType)
          return mismatch(result, "unexpected filter type");
        if (!equalBytes(input.msg.stopHash, tip.hash))
          return mismatch(result, "checkpoint stop hash does not match tip");
        if (
          input.msg.filterHeaders.length !==
          Math.floor(tip.height / CF_CHECKPT_INTERVAL)
        )
          return mismatch(result, "checkpoint count does not match tip height");
        for (let i = 0; i < input.msg.filterHeaders.length; i++) {
          // Copy: state must not alias caller-owned buffers.
          checkpoints.set(
            (i + 1) * CF_CHECKPT_INTERVAL,
            input.msg.filterHeaders[i]!.slice(),
          );
        }
        result.events.push({
          type: "checkpointAccepted",
          headers: input.msg.filterHeaders.map((header) => header.slice()),
        });
        nextHeaderHeight = 0;
        requestHeaders(result, nextHeaderHeight);
        return result;
      }

      if (input.type === "cfheaders") {
        if (tip === undefined || nextHeaderHeight !== input.startHeight)
          return mismatch(result, "unexpected cfheaders range");
        const stop = headerStop(input.startHeight);
        if (input.msg.filterType !== filterType)
          return mismatch(result, "unexpected filter type");
        if (!equalBytes(input.msg.stopHash, hashAtHeight(stop)))
          return mismatch(result, "cfheaders stop hash does not match requested range");
        if (input.msg.filterHashes.length !== stop - input.startHeight + 1)
          return mismatch(result, "cfheaders length does not match requested range");
        const expectedPrevious =
          input.startHeight === 0
            ? new Uint8Array(32)
            : headersByHeight.get(input.startHeight - 1);
        if (
          expectedPrevious === undefined ||
          !equalBytes(input.msg.previousFilterHeader, expectedPrevious)
        )
          return mismatch(result, "cfheaders previous header does not match");

        const headers = deriveFilterHeaders(
          input.msg.previousFilterHeader,
          input.msg.filterHashes,
        );
        for (let height = input.startHeight; height <= stop; height++) {
          const checkpoint = checkpoints.get(height);
          if (checkpoint !== undefined && !equalBytes(headers[height - input.startHeight]!, checkpoint))
            return mismatch(result, "derived header does not match checkpoint", height);
        }
        headers.forEach((header, index) =>
          headersByHeight.set(input.startHeight + index, header),
        );
        result.events.push({
          type: "headersAccepted",
          fromHeight: input.startHeight,
          // Copies: event consumers must not be able to mutate stored state.
          headers: headers.map((header) => header.slice()),
        });
        nextHeaderHeight = stop + 1;
        if (nextHeaderHeight <= tip.height) requestHeaders(result, nextHeaderHeight);
        else result.events.push({ type: "idle" });
        return result;
      }

      if (input.type === "requestFilters") {
        if (tip === undefined) return mismatch(result, "tip is not set");
        if (
          !Number.isInteger(input.fromHeight) ||
          !Number.isInteger(input.toHeight) ||
          input.fromHeight < 0 ||
          input.fromHeight > input.toHeight ||
          input.toHeight > tip.height
        )
          throw new Error("invalid filter range");
        for (let height = input.fromHeight; height <= input.toHeight; height++) {
          if (!headersByHeight.has(height))
            throw new Error("filter header is unknown");
        }
        for (
          let startHeight = input.fromHeight;
          startHeight <= input.toHeight;
          startHeight += filterBatchSize
        ) {
          const stop = Math.min(
            startHeight + filterBatchSize - 1,
            input.toHeight,
          );
          assertGetCFiltersRange(startHeight, stop);
          result.send.push({
            command: "getcfilters",
            msg: {
              filterType,
              startHeight,
              stopHash: hashAtHeight(stop),
            },
          });
        }
        return result;
      }

      if (input.msg.filterType !== filterType)
        return mismatch(result, "unexpected filter type", input.height);
      if (!equalBytes(input.msg.blockHash, hashAtHeight(input.height)))
        return mismatch(result, "cfilter block hash does not match height", input.height);
      const expectedFilterHeader = headersByHeight.get(input.height);
      const previousFilterHeader =
        input.height === 0 ? new Uint8Array(32) : headersByHeight.get(input.height - 1);
      if (expectedFilterHeader === undefined || previousFilterHeader === undefined)
        return mismatch(result, "filter header is unknown", input.height);
      if (
        !verifyCFilterAgainstHeader({
          filterBytes: input.msg.filterBytes,
          previousFilterHeader,
          expectedFilterHeader,
        })
      )
        return mismatch(result, "compact filter does not match header", input.height);
      result.events.push({
        type: "filterAccepted",
        height: input.height,
        blockHash: input.msg.blockHash.slice(),
        filterBytes: input.msg.filterBytes.slice(),
      });
      return result;
    },

    getFilterHeader(height: number): Uint8Array | undefined {
      return headersByHeight.get(height)?.slice();
    },
  };
}
