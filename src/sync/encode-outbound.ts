import { BIP157_SHORT_IDS } from "../wire/constants.ts";
import {
  encodeGetCFCheckpt,
  encodeGetCFHeaders,
  encodeGetCFilters,
} from "../wire/encode.ts";
import type { OutboundMessage } from "./types.ts";

export type EncodedOutbound = {
  command: "getcfcheckpt" | "getcfheaders" | "getcfilters";
  shortId: number;
  payload: Uint8Array;
};

/**
 * Encode a sync-machine outbound intent into a BIP-157 payload ready for
 * BIP-324 `opaque` framing (short ID or long command name).
 */
export function encodeOutbound(msg: OutboundMessage): EncodedOutbound {
  switch (msg.command) {
    case "getcfcheckpt":
      return {
        command: "getcfcheckpt",
        shortId: BIP157_SHORT_IDS.getcfcheckpt,
        payload: encodeGetCFCheckpt(msg.msg),
      };
    case "getcfheaders":
      return {
        command: "getcfheaders",
        shortId: BIP157_SHORT_IDS.getcfheaders,
        payload: encodeGetCFHeaders(msg.msg),
      };
    case "getcfilters":
      return {
        command: "getcfilters",
        shortId: BIP157_SHORT_IDS.getcfilters,
        payload: encodeGetCFilters(msg.msg),
      };
  }
}
