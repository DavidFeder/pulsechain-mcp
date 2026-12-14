/**
 * Public Ethereum Swap-log reads for research tools.
 * Decodes v2 and v3 Swap events only. Does not quote, sign, or call getReserves.
 * PulseChain subgraph reads do not use this module.
 */

import {
  decodeEventLog,
  encodeEventTopics,
  getAddress,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import type { AppConfig } from "../types.js";
import { getVerifiedEthereumClient } from "./rpc.js";

/** Newest blocks kept for a swap-log window. Not full history. */
export const ETH_SWAP_LOG_BLOCKS = 20;
/** Pairs queried together when the caller did not pass one pair. */
export const ETH_SWAP_LOG_PAIR_CAP = 4;
/** Decoded rows returned from one window. */
export const ETH_SWAP_LOG_ROW_CAP = 25;
/** Successful wallet receipts whose logs are decoded. */
export const ETH_SWAP_RECEIPT_CAP = 25;
/** In-memory ceiling so a busy window is not returned in full. */
const ETH_SWAP_LOG_KEEP = 200;

const V2_SWAP = {
  type: "event",
  name: "Swap",
  inputs: [
    { name: "sender", type: "address", indexed: true },
    { name: "amount0In", type: "uint256", indexed: false },
    { name: "amount1In", type: "uint256", indexed: false },
    { name: "amount0Out", type: "uint256", indexed: false },
    { name: "amount1Out", type: "uint256", indexed: false },
    { name: "to", type: "address", indexed: true },
  ],
} as const;

const V3_SWAP = {
  type: "event",
  name: "Swap",
  inputs: [
    { name: "sender", type: "address", indexed: true },
    { name: "recipient", type: "address", indexed: true },
    { name: "amount0", type: "int256", indexed: false },
    { name: "amount1", type: "int256", indexed: false },
    { name: "sqrtPriceX96", type: "uint160", indexed: false },
    { name: "liquidity", type: "uint128", indexed: false },
    { name: "tick", type: "int24", indexed: false },
  ],
} as const;

const PAIR_TOKENS = [
  {
    type: "function",
    name: "token0",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "token1",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
] as const;

function swapTopic(abi: typeof V2_SWAP | typeof V3_SWAP): Hex {
  const topic = encodeEventTopics({ abi: [abi], eventName: "Swap" })[0];
  if (!topic) throw new Error("Swap event topic is missing.");
  return topic;
}

export const ETHEREUM_V2_SWAP_TOPIC = swapTopic(V2_SWAP);
export const ETHEREUM_V3_SWAP_TOPIC = swapTopic(V3_SWAP);

export type EthereumSwapAmounts = {
  amount0In?: string;
  amount1In?: string;
  amount0Out?: string;
  amount1Out?: string;
  amount0?: string;
  amount1?: string;
};

export type EthereumDecodedSwap = {
  pair: string;
  tokens: { token0: string; token1: string } | null;
  amounts: EthereumSwapAmounts;
  /** Event shape. Not a venue name. */
  kind: "v2" | "v3";
  blockNumber: string | null;
  transactionHash: string | null;
  logIndex: number | null;
};

export type EthereumSwapWindow = {
  fromBlock: string | null;
  toBlock: string | null;
  blocks: number | null;
  pairsQueried: number;
  pairCap: number;
  rowCap: number;
  truncated: boolean;
};

type RawSwapLog = {
  address?: string;
  topics?: readonly string[];
  data?: string;
  blockNumber?: bigint | null;
  transactionHash?: string | null;
  logIndex?: number | null;
  removed?: boolean;
};

function bigintText(value: unknown): string | null {
  return typeof value === "bigint" ? value.toString() : null;
}

function blockText(value: bigint | null | undefined): string | null {
  return typeof value === "bigint" ? value.toString() : null;
}

export function decodeEthereumSwapLog(log: RawSwapLog): EthereumDecodedSwap | null {
  if (log.removed) return null;
  const topic0 = log.topics?.[0]?.toLowerCase();
  const data = log.data;
  if (!log.address || !topic0 || !data || !data.startsWith("0x")) return null;
  const kind =
    topic0 === ETHEREUM_V2_SWAP_TOPIC.toLowerCase()
      ? "v2"
      : topic0 === ETHEREUM_V3_SWAP_TOPIC.toLowerCase()
        ? "v3"
        : null;
  if (!kind) return null;
  let pair: string;
  try {
    pair = getAddress(log.address);
  } catch {
    return null;
  }
  try {
    const decoded = decodeEventLog({
      abi: kind === "v2" ? [V2_SWAP] : [V3_SWAP],
      eventName: "Swap",
      data: data as Hex,
      topics: log.topics as [Hex, ...Hex[]],
    });
    const args = decoded.args as Record<string, unknown>;
    const amounts: EthereumSwapAmounts =
      kind === "v2"
        ? {
            amount0In: bigintText(args.amount0In) ?? "",
            amount1In: bigintText(args.amount1In) ?? "",
            amount0Out: bigintText(args.amount0Out) ?? "",
            amount1Out: bigintText(args.amount1Out) ?? "",
          }
        : {
            amount0: bigintText(args.amount0) ?? "",
            amount1: bigintText(args.amount1) ?? "",
          };
    if (Object.values(amounts).some((value) => value === "")) return null;
    return {
      pair,
      tokens: null,
      amounts,
      kind,
      blockNumber: blockText(log.blockNumber),
      transactionHash: log.transactionHash ?? null,
      logIndex: typeof log.logIndex === "number" ? log.logIndex : null,
    };
  } catch {
    return null;
  }
}

function newer(a: EthereumDecodedSwap, b: EthereumDecodedSwap): number {
  const blockA = a.blockNumber ? BigInt(a.blockNumber) : -1n;
  const blockB = b.blockNumber ? BigInt(b.blockNumber) : -1n;
  if (blockA !== blockB) return blockA > blockB ? -1 : 1;
  return (b.logIndex ?? -1) - (a.logIndex ?? -1);
}

function normalizePairs(pairs: string[]): Address[] {
  const out: Address[] = [];
  const seen = new Set<string>();
  for (const pair of pairs) {
    try {
      const addr = getAddress(pair);
      const key = addr.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(addr);
      if (out.length >= ETH_SWAP_LOG_PAIR_CAP) break;
    } catch {
      // Skip an unusable address. Do not invent a pair.
    }
  }
  return out;
}

async function readPairTokens(
  client: PublicClient,
  pair: Address,
): Promise<{ token0: string; token1: string } | null> {
  try {
    const [token0, token1] = await Promise.all([
      client.readContract({
        address: pair,
        abi: PAIR_TOKENS,
        functionName: "token0",
      }),
      client.readContract({
        address: pair,
        abi: PAIR_TOKENS,
        functionName: "token1",
      }),
    ]);
    if (typeof token0 !== "string" || typeof token1 !== "string") return null;
    return { token0: getAddress(token0), token1: getAddress(token1) };
  } catch {
    return null;
  }
}

async function fillTokens(
  client: PublicClient,
  rows: EthereumDecodedSwap[],
): Promise<EthereumDecodedSwap[]> {
  const cache = new Map<string, { token0: string; token1: string } | null>();
  const unique = [...new Set(rows.map((row) => row.pair))];
  await Promise.all(
    unique.map(async (pair) => {
      cache.set(pair.toLowerCase(), await readPairTokens(client, getAddress(pair)));
    }),
  );
  return rows.map((row) => ({
    ...row,
    tokens: cache.get(row.pair.toLowerCase()) ?? null,
  }));
}

function emptyWindow(rowCap: number): EthereumSwapWindow {
  return {
    fromBlock: null,
    toBlock: null,
    blocks: null,
    pairsQueried: 0,
    pairCap: ETH_SWAP_LOG_PAIR_CAP,
    rowCap,
    truncated: false,
  };
}

/**
 * Newest Swap logs for a few pair addresses.
 * Throws when the log read itself fails. An empty window returns no rows.
 */
export async function loadEthereumPairSwapWindow(
  config: AppConfig,
  pairs: string[],
  input: { first?: number },
): Promise<{ swaps: EthereumDecodedSwap[]; window: EthereumSwapWindow }> {
  const rowCap = Math.min(
    Math.max(input.first ?? ETH_SWAP_LOG_ROW_CAP, 1),
    ETH_SWAP_LOG_ROW_CAP,
  );
  const queried = normalizePairs(pairs);
  if (queried.length === 0) {
    return { swaps: [], window: emptyWindow(rowCap) };
  }
  const client = await getVerifiedEthereumClient(config);
  const latest = await client.getBlockNumber();
  const span = BigInt(ETH_SWAP_LOG_BLOCKS - 1);
  const fromBlock = latest > span ? latest - span : 0n;
  const logs = await client.getLogs({
    address: queried.length === 1 ? queried[0] : queried,
    fromBlock,
    toBlock: latest,
    events: [V2_SWAP, V3_SWAP],
  });
  const allowed = new Set(queried.map((pair) => pair.toLowerCase()));
  const decoded = logs
    .map((log) => decodeEthereumSwapLog(log))
    .filter((row): row is EthereumDecodedSwap => row !== null)
    .filter((row) => allowed.has(row.pair.toLowerCase()))
    .sort(newer);
  const kept = decoded.slice(0, ETH_SWAP_LOG_KEEP);
  const page = kept.slice(0, rowCap);
  const filled = await fillTokens(client, page);
  return {
    swaps: filled,
    window: {
      fromBlock: fromBlock.toString(),
      toBlock: latest.toString(),
      blocks: ETH_SWAP_LOG_BLOCKS,
      pairsQueried: queried.length,
      pairCap: ETH_SWAP_LOG_PAIR_CAP,
      rowCap,
      truncated: decoded.length > page.length,
    },
  };
}

function isTxHash(value: string | null | undefined): value is Hex {
  return typeof value === "string" && /^0x[a-fA-F0-9]{64}$/.test(value);
}

/**
 * Decode Swap logs from successful receipts.
 * A missing receipt is counted in `errors` and contributes no rows.
 */
export async function readEthereumReceiptSwaps(
  config: AppConfig,
  hashes: Array<string | null | undefined>,
): Promise<{ byHash: Map<string, EthereumDecodedSwap[]>; errors: number }> {
  const unique: Hex[] = [];
  const seen = new Set<string>();
  for (const hash of hashes) {
    if (!isTxHash(hash)) continue;
    const key = hash.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(hash);
    if (unique.length >= ETH_SWAP_RECEIPT_CAP) break;
  }
  const byHash = new Map<string, EthereumDecodedSwap[]>();
  if (unique.length === 0) return { byHash, errors: 0 };
  const client = await getVerifiedEthereumClient(config);
  const pending = await Promise.all(
    unique.map(async (hash) => {
      try {
        const receipt = await client.getTransactionReceipt({ hash });
        if (receipt.status !== "success") return { hash, rows: [], error: false };
        const rows = (receipt.logs ?? [])
          .map((log) => decodeEthereumSwapLog(log))
          .filter((row): row is EthereumDecodedSwap => row !== null)
          .sort((a, b) => (a.logIndex ?? 0) - (b.logIndex ?? 0));
        return { hash, rows, error: false };
      } catch {
        return { hash, rows: [] as EthereumDecodedSwap[], error: true };
      }
    }),
  );
  const filled = await fillTokens(
    client,
    pending.flatMap((item) => item.rows),
  );
  let cursor = 0;
  let errors = 0;
  for (const item of pending) {
    byHash.set(item.hash.toLowerCase(), filled.slice(cursor, cursor + item.rows.length));
    cursor += item.rows.length;
    if (item.error) errors += 1;
  }
  return { byHash, errors };
}
