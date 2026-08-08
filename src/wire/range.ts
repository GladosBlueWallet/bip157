import {
  MAX_GETCFHEADERS_RANGE,
  MAX_GETCFILTERS_RANGE,
} from "./constants.ts";

/**
 * Enforce BIP-157 / Bitcoin Core height-range rules for filter requests.
 * Core disconnects when `stopHeight - startHeight >= maxDiff`.
 */
export function assertHeightRange(
  startHeight: number,
  stopHeight: number,
  maxDiff: number,
  label: string,
): void {
  if (!Number.isInteger(startHeight) || startHeight < 0) {
    throw new Error(`${label} startHeight must be a non-negative integer`);
  }
  if (!Number.isInteger(stopHeight) || stopHeight < startHeight) {
    throw new Error(
      `${label} stopHeight must be an integer >= startHeight`,
    );
  }
  if (stopHeight - startHeight >= maxDiff) {
    throw new Error(
      `${label} range too large: stopHeight - startHeight = ${
        stopHeight - startHeight
      } (must be < ${maxDiff})`,
    );
  }
}

export function assertGetCFiltersRange(
  startHeight: number,
  stopHeight: number,
): void {
  assertHeightRange(
    startHeight,
    stopHeight,
    MAX_GETCFILTERS_RANGE,
    "getcfilters",
  );
}

export function assertGetCFHeadersRange(
  startHeight: number,
  stopHeight: number,
): void {
  assertHeightRange(
    startHeight,
    stopHeight,
    MAX_GETCFHEADERS_RANGE,
    "getcfheaders",
  );
}
