export const FILTER_TYPE_BASIC = 0x00;

/**
 * Max filters per `getcfilters` / hashes per `cfheaders` response, matching
 * Bitcoin Core `MAX_GETCFILTERS_SIZE` / `MAX_GETCFHEADERS_SIZE`.
 * Core disconnects when `stopHeight - startHeight >=` these values, so a
 * request may cover at most this many blocks (`stop = start + N - 1`).
 */
export const MAX_GETCFILTERS_RANGE = 1000;
export const MAX_GETCFHEADERS_RANGE = 2000;
/**
 * Cap on `cfcheckpt` header count. 65_535 keeps the CompactSize count within
 * the 1-3 byte `FilterHeadersLength` field of the BIP-157 message table.
 */
export const MAX_CFCHECKPT_HEADERS = 65_535;
export const CF_CHECKPT_INTERVAL = 1000;

/** Bitcoin Core `NODE_COMPACT_FILTERS` service bit (BIP-157). */
export const NODE_COMPACT_FILTERS = 1 << 6;

/**
 * Max encoded filter byte length accepted in a `cfilter` payload.
 * Bitcoin Core caps the whole message payload at
 * `MAX_PROTOCOL_MESSAGE_LENGTH` (4_000_000), so the filter body may be at
 * most that minus the envelope: 1 (type) + 32 (block hash) + 5 (CompactSize).
 */
export const MAX_CFILTER_BYTES = 4_000_000 - 1 - 32 - 5;

/** BIP-324 short message type IDs for BIP-157 commands (Bitcoin Core / bip324). */
export const BIP157_SHORT_IDS = {
  getcfilters: 22,
  cfilter: 23,
  getcfheaders: 24,
  cfheaders: 25,
  getcfcheckpt: 26,
  cfcheckpt: 27,
} as const;

export type Bip157Command = keyof typeof BIP157_SHORT_IDS;
