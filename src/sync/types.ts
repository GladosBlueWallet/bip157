import type {
  CFCheckpt,
  CFHeaders,
  CFilter,
  GetCFCheckpt,
  GetCFHeaders,
  GetCFilters,
} from "../wire/types.ts";

export type FilterSyncOptions = {
  filterType?: number;
  /** Required: height → block hash (internal) for the active chain */
  blockHashAt(height: number): Uint8Array;
  /**
   * Max headers per request after the last checkpoint.
   * Intervals that still have a checkpoint always end at that checkpoint.
   */
  headerBatchSize?: number;
  filterBatchSize?: number;
};

export type BlockHeaderTip = {
  height: number;
  hash: Uint8Array;
};

export type SyncInput =
  | { type: "setTip"; tip: BlockHeaderTip }
  | { type: "start" }
  | { type: "cfcheckpt"; msg: CFCheckpt }
  | { type: "cfheaders"; msg: CFHeaders; startHeight: number }
  | { type: "cfilter"; msg: CFilter; height: number }
  | { type: "requestFilters"; fromHeight: number; toHeight: number };

export type OutboundMessage =
  | { command: "getcfcheckpt"; msg: GetCFCheckpt }
  | { command: "getcfheaders"; msg: GetCFHeaders }
  | { command: "getcfilters"; msg: GetCFilters };

export type SyncEvent =
  | { type: "checkpointAccepted"; headers: Uint8Array[] }
  | { type: "headersAccepted"; fromHeight: number; headers: Uint8Array[] }
  | {
      type: "filterAccepted";
      height: number;
      blockHash: Uint8Array;
      filterBytes: Uint8Array;
    }
  | { type: "mismatch"; reason: string; height?: number }
  | { type: "idle" };

export type SyncOutput = {
  send: OutboundMessage[];
  events: SyncEvent[];
};

export type FilterSync = {
  push(input: SyncInput): SyncOutput;
  getFilterHeader(height: number): Uint8Array | undefined;
};
