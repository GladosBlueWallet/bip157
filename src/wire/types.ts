export type GetCFilters = {
  filterType: number;
  startHeight: number;
  stopHash: Uint8Array; // 32 bytes, internal order
};

export type CFilter = {
  filterType: number;
  blockHash: Uint8Array;
  filterBytes: Uint8Array;
};

export type GetCFHeaders = {
  filterType: number;
  startHeight: number;
  stopHash: Uint8Array;
};

export type CFHeaders = {
  filterType: number;
  stopHash: Uint8Array;
  previousFilterHeader: Uint8Array;
  filterHashes: Uint8Array[];
};

export type GetCFCheckpt = {
  filterType: number;
  stopHash: Uint8Array;
};

export type CFCheckpt = {
  filterType: number;
  stopHash: Uint8Array;
  filterHeaders: Uint8Array[];
};
