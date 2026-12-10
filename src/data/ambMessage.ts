/**
 * Decode a stored Arbitrary Message Bridge payload.
 * The layout is the public header packed by the tokenbridge AMB.
 * Nothing here recovers signatures, relays, or builds a transaction.
 */

import { getAddress, type Address, type Hex } from "viem";

/** Fixed header before the variable-length chain ids. 32+20+20+4+1+1+1. */
const HEADER_FIXED_BYTES = 79;
const MAX_CHAIN_ID_BYTES = 32;

export interface AmbMessageHeader {
  messageId: Hex;
  sender: Address;
  executor: Address;
  gasLimit: string;
  dataType: number;
  sourceChainId: string;
  destinationChainId: string;
  dataSelector: Hex | null;
  dataByteLength: number;
}

export type BridgeMessageOutcome =
  | "unavailable"
  | "failed"
  | "executed"
  | "pending"
  | "settled"
  | "not_stored";

function hexBody(payload: string): string | null {
  if (!/^0x[0-9a-fA-F]*$/.test(payload)) return null;
  const body = payload.slice(2).toLowerCase();
  if (body.length % 2 !== 0) return null;
  return body;
}

function byteAt(body: string, index: number): number | null {
  const slice = body.slice(index * 2, index * 2 + 2);
  if (slice.length !== 2) return null;
  const value = Number.parseInt(slice, 16);
  return Number.isFinite(value) ? value : null;
}

function addressAt(body: string, offset: number): Address | null {
  const slice = body.slice(offset * 2, (offset + 20) * 2);
  if (slice.length !== 40) return null;
  try {
    return getAddress(`0x${slice}`);
  } catch {
    return null;
  }
}

function chainIdAt(body: string, offset: number, length: number): string | null {
  if (length === 0) return "0";
  const slice = body.slice(offset * 2, (offset + length) * 2);
  if (slice.length !== length * 2) return null;
  if (length > 8) return `0x${slice}`;
  return BigInt(`0x${slice}`).toString();
}

/**
 * Public AMB header. Returns null when the bytes are not that header.
 * The caller keeps the raw byte length either way. Data after the header
 * is not returned, only its length and the first four bytes.
 */
export function decodeAmbMessage(payload: Hex): AmbMessageHeader | null {
  const body = hexBody(payload);
  if (!body) return null;
  const totalBytes = body.length / 2;
  if (totalBytes < HEADER_FIXED_BYTES) return null;
  const messageId = `0x${body.slice(0, 64)}` as Hex;
  const sender = addressAt(body, 32);
  const executor = addressAt(body, 52);
  const gasHex = body.slice(72 * 2, 76 * 2);
  const sourceLength = byteAt(body, 76);
  const destinationLength = byteAt(body, 77);
  const dataType = byteAt(body, 78);
  if (
    !sender ||
    !executor ||
    gasHex.length !== 8 ||
    sourceLength === null ||
    destinationLength === null ||
    dataType === null ||
    sourceLength > MAX_CHAIN_ID_BYTES ||
    destinationLength > MAX_CHAIN_ID_BYTES
  ) {
    return null;
  }
  const dataStart = HEADER_FIXED_BYTES + sourceLength + destinationLength;
  if (totalBytes < dataStart) return null;
  const sourceChainId = chainIdAt(body, HEADER_FIXED_BYTES, sourceLength);
  const destinationChainId = chainIdAt(
    body,
    HEADER_FIXED_BYTES + sourceLength,
    destinationLength,
  );
  if (sourceChainId === null || destinationChainId === null) return null;
  const dataHex = body.slice(dataStart * 2);
  const dataByteLength = dataHex.length / 2;
  const dataSelector =
    dataByteLength >= 4 ? (`0x${dataHex.slice(0, 8)}` as Hex) : null;
  return {
    messageId,
    sender,
    executor,
    gasLimit: BigInt(`0x${gasHex}`).toString(),
    dataType,
    sourceChainId,
    destinationChainId,
    dataSelector,
    dataByteLength,
  };
}

/** Label for the public message views. It does not execute or relay. */
export function bridgeMessageOutcome(input: {
  status: "stored" | "failed" | "not_stored" | "unavailable";
  executed: boolean | null;
  transactionHash: Hex | null;
  messageFixed: boolean | null;
}): BridgeMessageOutcome {
  if (input.status === "unavailable") return "unavailable";
  if (input.status === "failed") return "failed";
  if (input.status === "stored") {
    return input.executed === true ? "executed" : "pending";
  }
  if (
    input.transactionHash !== null ||
    input.messageFixed === true ||
    input.executed === true
  ) {
    return "settled";
  }
  return "not_stored";
}
