import {
  createPublicClient,
  formatBlock,
  formatEther,
  numberToHex,
  type Address,
  type Chain,
  type EstimateGasParameters,
  type Hex,
  type PublicClient,
  type Transport,
} from "viem";
import { mainnet, pulsechain, pulsechainV4 } from "viem/chains";
import { ethereumReadTargets } from "../config.js";
import {
  DEFAULT_EXPLORER_API,
  DEFAULT_EXPLORER_UI,
  DEFAULT_PULSEX_SUBGRAPH_V1,
  DEFAULT_PULSEX_SUBGRAPH_V2,
  DEFAULT_TESTNET_EXPLORER_API,
  DEFAULT_TESTNET_PULSEX_SUBGRAPH_V1,
  ETHEREUM_CHAIN_ID,
} from "../constants.js";
import type { AppConfig, NetworkMismatchInfo } from "../types.js";
import { RpcError, mapUnknownError, rpcErrorForChain } from "../utils/errors.js";
import { assertAddress, assertTxHash } from "../utils/safety.js";
import { transactionCountFromRpcBlock } from "./blockTransactions.js";
import {
  createMultiRpcTransport,
  getActiveRpcUrl,
  getMultiRpcPool,
  getMultiRpcState,
  getRpcHealthSummary,
  getRpcStatusSnapshot,
  probeRpcEndpoints,
  resetMultiRpcState,
  setMultiRpcFetch,
} from "./multiRpc.js";

let client: PublicClient | undefined;
let transport: Transport | undefined;
/** Fingerprint of urls + timeout + network used to build `client`. */
let clientKey: string | undefined;

/** Separate Ethereum research client. Never replaces the PulseChain client. */
let ethClient: PublicClient | undefined;
let ethKey: string | undefined;
let ethVerifiedKey: string | undefined;

function clientCacheKey(config: AppConfig): string {
  return `${config.network}|${config.httpTimeoutMs}|${config.rpcUrls.join(",")}`;
}

/** viem chain for this config — used by both public reads and wallet signing. */
export function chainForConfig(config: Pick<AppConfig, "network">): Chain {
  return config.network === "testnet" ? pulsechainV4 : pulsechain;
}

/** Numeric chain id for this config (mainnet 369 / testnet 943). */
export function chainIdForConfig(config: Pick<AppConfig, "network">): number {
  return chainForConfig(config).id;
}

function urlHost(value: string): string {
  return new URL(value).host;
}

export const TESTNET_MAINNET_DEFAULTS_WARNING =
  "PULSECHAIN_NETWORK=testnet (chain 943) but explorer and/or PulseX subgraph URLs still use the mainnet hosts (" +
  `${urlHost(DEFAULT_EXPLORER_UI)} / ${urlHost(DEFAULT_PULSEX_SUBGRAPH_V1)}). Official testnet defaults are ` +
  `${urlHost(DEFAULT_TESTNET_EXPLORER_API)} and ${urlHost(DEFAULT_TESTNET_PULSEX_SUBGRAPH_V1)} — set PULSECHAIN_EXPLORER_API and PULSEX_SUBGRAPH_V1/V2, or omit them so loadConfig applies those testnet defaults.`;

/**
 * When testnet still points explorer/subgraph at shipped mainnet defaults.
 * Returns `undefined` on mainnet and on testnet with all three URLs overridden.
 */
export function networkMismatchForConfig(
  config: Pick<
    AppConfig,
    "network" | "explorerApi" | "pulseXSubgraphV1" | "pulseXSubgraphV2"
  >,
): NetworkMismatchInfo | undefined {
  if (config.network !== "testnet") return undefined;
  const explorerApiIsMainnetDefault = config.explorerApi === DEFAULT_EXPLORER_API;
  const pulseXSubgraphV1IsMainnetDefault =
    config.pulseXSubgraphV1 === DEFAULT_PULSEX_SUBGRAPH_V1;
  const pulseXSubgraphV2IsMainnetDefault =
    config.pulseXSubgraphV2 === DEFAULT_PULSEX_SUBGRAPH_V2;
  if (
    !explorerApiIsMainnetDefault &&
    !pulseXSubgraphV1IsMainnetDefault &&
    !pulseXSubgraphV2IsMainnetDefault
  ) {
    return undefined;
  }
  return {
    warning: TESTNET_MAINNET_DEFAULTS_WARNING,
    explorerApiIsMainnetDefault,
    pulseXSubgraphV1IsMainnetDefault,
    pulseXSubgraphV2IsMainnetDefault,
  };
}

export const MAINNET_ONLY_AGGREGATOR_WARNING =
  "Piteas / Switch / PulseSwap quotes are PulseChain mainnet-only (chain 369) and are not valid for this server's testnet (943). Reported chainId is the aggregator's chain, not the configured network.";

/** Tool-result warnings when a mainnet-only aggregator is used on testnet. */
export function mainnetOnlyAggregatorWarnings(
  config: Pick<AppConfig, "network">,
): string[] | undefined {
  return config.network === "testnet"
    ? [MAINNET_ONLY_AGGREGATOR_WARNING]
    : undefined;
}

function ensureClient(config: AppConfig): void {
  const key = clientCacheKey(config);
  if (!client || !transport || clientKey !== key) {
    // Preserve test-injected fetch across client rebuilds
    const existingFetch = getMultiRpcState()?.fetchFn;
    transport = createMultiRpcTransport({
      urls: config.rpcUrls.length > 0 ? config.rpcUrls : [config.rpcUrl],
      timeoutMs: config.httpTimeoutMs,
      fetchFn: existingFetch,
    });
    client = createPublicClient({
      chain: chainForConfig(config),
      transport,
    });
    clientKey = key;
  }
}

/**
 * Build (or reuse) a PublicClient with multi-RPC failover transport.
 * All chain/analytics RPC reads should go through this.
 */
export function getPublicClient(config: AppConfig): PublicClient {
  ensureClient(config);
  return client!;
}

/** Multi-RPC-aware transport for wallet clients (sendTransaction, etc.). */
export function getRpcTransport(config: AppConfig): Transport {
  ensureClient(config);
  return transport!;
}

export function resetRpcClient(): void {
  client = undefined;
  transport = undefined;
  clientKey = undefined;
  ethClient = undefined;
  ethKey = undefined;
  ethVerifiedKey = undefined;
  resetMultiRpcState();
}

/**
 * Public client for Ethereum mainnet research reads.
 * Uses the `ethereum` failover pool. Does not touch the PulseChain client.
 * Verifies `eth_chainId` is 1 once per URL list.
 */
export async function getVerifiedEthereumClient(
  config: AppConfig,
): Promise<PublicClient> {
  const targets = ethereumReadTargets(config);
  const key = `${config.httpTimeoutMs}|${targets.rpcUrls.join(",")}`;
  if (!ethClient || ethKey !== key) {
    const existingFetch = getMultiRpcPool("ethereum")?.fetchFn;
    ethClient = createPublicClient({
      chain: mainnet,
      transport: createMultiRpcTransport({
        urls: targets.rpcUrls,
        timeoutMs: config.httpTimeoutMs,
        fetchFn: existingFetch,
        pool: "ethereum",
      }),
    });
    ethKey = key;
    ethVerifiedKey = undefined;
  }
  if (ethVerifiedKey !== key) {
    const live = await ethClient.getChainId();
    if (live !== ETHEREUM_CHAIN_ID) {
      throw rpcErrorForChain(
        "ethereum",
        `RPC eth_chainId is ${live} but Ethereum research expects chainId ${ETHEREUM_CHAIN_ID}.`,
      );
    }
    ethVerifiedKey = key;
  }
  return ethClient;
}

export {
  getActiveRpcUrl,
  getMultiRpcState,
  getRpcHealthSummary,
  getRpcStatusSnapshot,
  probeRpcEndpoints,
  setMultiRpcFetch,
  resetMultiRpcState,
};

export async function getBlockNumber(config: AppConfig): Promise<bigint> {
  try {
    return await getPublicClient(config).getBlockNumber();
  } catch (err) {
    throw mapUnknownError(err, "getBlockNumber");
  }
}

export async function getNativeBalance(
  config: AppConfig,
  address: string,
): Promise<{ address: `0x${string}`; balanceWei: string; balancePls: string }> {
  const addr = assertAddress(address);
  try {
    const balance = await getPublicClient(config).getBalance({ address: addr });
    return {
      address: addr,
      balanceWei: balance.toString(),
      balancePls: formatEther(balance),
    };
  } catch (err) {
    throw new RpcError(
      err instanceof Error ? err.message : "Failed to fetch balance",
    );
  }
}

export type BlockSummary = {
  number: string | null;
  hash: string | null;
  timestamp: string;
  parentHash: string;
  miner: string;
  gasUsed: string;
  gasLimit: string;
  baseFeePerGas: string | null;
  /** Transaction count. An empty array is 0. A missing field is an error. */
  transactions: number;
};

/**
 * Block summary from the raw eth_getBlockByNumber payload.
 * Counts `transactions` before viem formatting, which turns a missing field into [].
 */
export async function fetchBlockSummary(
  client: PublicClient,
  blockNumberOrTag?: bigint | "latest" | "earliest" | "pending",
): Promise<BlockSummary> {
  const blockParam =
    blockNumberOrTag === undefined || blockNumberOrTag === "latest"
      ? "latest"
      : typeof blockNumberOrTag === "bigint"
        ? numberToHex(blockNumberOrTag)
        : blockNumberOrTag;

  const raw = await client.request({
    method: "eth_getBlockByNumber",
    params: [blockParam, false],
  });
  if (raw === null || raw === undefined) {
    throw new Error(`Block not found: ${blockParam}`);
  }

  const transactions = transactionCountFromRpcBlock(raw);
  const block = formatBlock(raw);

  return {
    number: block.number !== null ? block.number.toString() : null,
    hash: block.hash,
    timestamp: block.timestamp.toString(),
    parentHash: block.parentHash,
    miner: block.miner,
    gasUsed: block.gasUsed.toString(),
    gasLimit: block.gasLimit.toString(),
    baseFeePerGas:
      block.baseFeePerGas !== null && block.baseFeePerGas !== undefined
        ? block.baseFeePerGas.toString()
        : null,
    // Count only. A full hash list can be huge.
    transactions,
  };
}

export async function getBlock(
  config: AppConfig,
  blockNumberOrTag?: bigint | "latest" | "earliest" | "pending",
): Promise<BlockSummary> {
  try {
    return await fetchBlockSummary(getPublicClient(config), blockNumberOrTag);
  } catch (err) {
    if (err instanceof RpcError) throw err;
    throw new RpcError(
      err instanceof Error ? err.message : "Failed to fetch block",
    );
  }
}

export async function getTransaction(
  config: AppConfig,
  hash: string,
): Promise<Record<string, unknown>> {
  const txHash = assertTxHash(hash);
  try {
    const tx = await getPublicClient(config).getTransaction({ hash: txHash });
    if (!tx) {
      throw new RpcError(`Transaction not found: ${txHash}`);
    }
    return {
      hash: tx.hash,
      from: tx.from,
      to: tx.to,
      value: tx.value.toString(),
      nonce: tx.nonce,
      gas: tx.gas.toString(),
      gasPrice: tx.gasPrice !== undefined ? tx.gasPrice.toString() : undefined,
      maxFeePerGas:
        tx.maxFeePerGas !== undefined ? tx.maxFeePerGas.toString() : undefined,
      maxPriorityFeePerGas:
        tx.maxPriorityFeePerGas !== undefined
          ? tx.maxPriorityFeePerGas.toString()
          : undefined,
      input: tx.input,
      blockNumber:
        tx.blockNumber !== null && tx.blockNumber !== undefined
          ? tx.blockNumber.toString()
          : null,
      blockHash: tx.blockHash,
      transactionIndex: tx.transactionIndex,
      type: tx.type,
      chainId: tx.chainId,
    };
  } catch (err) {
    if (err instanceof RpcError) throw err;
    throw new RpcError(
      err instanceof Error ? err.message : "Failed to fetch transaction",
    );
  }
}

export async function getTransactionReceipt(
  config: AppConfig,
  hash: string,
): Promise<Record<string, unknown> | null> {
  const txHash = assertTxHash(hash);
  try {
    const receipt = await getPublicClient(config).getTransactionReceipt({
      hash: txHash,
    });
    if (!receipt) return null;
    return {
      transactionHash: receipt.transactionHash,
      status: receipt.status,
      blockNumber: receipt.blockNumber.toString(),
      blockHash: receipt.blockHash,
      from: receipt.from,
      to: receipt.to,
      gasUsed: receipt.gasUsed.toString(),
      effectiveGasPrice: receipt.effectiveGasPrice.toString(),
      contractAddress: receipt.contractAddress,
      logsCount: receipt.logs.length,
    };
  } catch (err) {
    throw new RpcError(
      err instanceof Error ? err.message : "Failed to fetch receipt",
    );
  }
}

export async function estimateGas(
  config: AppConfig,
  params: {
    to?: string;
    from?: string;
    data?: string;
    value?: string;
  },
): Promise<{ gasEstimate: string }> {
  try {
    const estimateParams: EstimateGasParameters = {};
    if (params.to) estimateParams.to = assertAddress(params.to);
    if (params.from) estimateParams.account = assertAddress(params.from);
    if (params.data) estimateParams.data = params.data as Hex;
    if (params.value !== undefined) {
      estimateParams.value = BigInt(params.value);
    }
    const gas = await getPublicClient(config).estimateGas(estimateParams);
    return { gasEstimate: gas.toString() };
  } catch (err) {
    throw new RpcError(
      err instanceof Error ? err.message : "Failed to estimate gas",
    );
  }
}

export async function ethCall(
  config: AppConfig,
  params: {
    to: string;
    data: string;
    from?: string;
    value?: string;
    blockNumber?: bigint;
  },
): Promise<{ data: Hex }> {
  try {
    const client = getPublicClient(config);
    const data = await client.call({
      to: assertAddress(params.to),
      data: params.data as Hex,
      ...(params.from
        ? { account: assertAddress(params.from) }
        : {}),
      ...(params.value !== undefined ? { value: BigInt(params.value) } : {}),
      ...(params.blockNumber !== undefined
        ? { blockNumber: params.blockNumber }
        : {}),
    });
    return { data: (data.data ?? "0x") as Hex };
  } catch (err) {
    throw new RpcError(
      err instanceof Error ? err.message : "eth_call failed",
    );
  }
}

export async function getChainId(config: AppConfig): Promise<number> {
  try {
    const id = await getPublicClient(config).getChainId();
    return id;
  } catch (err) {
    throw new RpcError(
      err instanceof Error ? err.message : "Failed to fetch chain id",
    );
  }
}

/**
 * Compare a live `eth_chainId` to configured 369/943. Pure — used by the
 * async RPC wrapper and unit tests.
 */
export function assertLiveChainIdMatchesConfig(
  live: number,
  config: Pick<AppConfig, "network">,
): number {
  const expected = chainIdForConfig(config);
  if (!Number.isInteger(live)) {
    throw new RpcError(
      `RPC eth_chainId is not an integer (${String(live)}). ` +
        `Configured chain is ${expected} (${config.network}).`,
    );
  }
  if (live !== expected) {
    throw new RpcError(
      `RPC eth_chainId is ${live} but this process is configured for chainId ${expected} (${config.network}). ` +
        "Refusing to propose or sign on a mismatched chain. " +
        "Fix PULSECHAIN_RPC_URLS or PULSECHAIN_NETWORK.",
    );
  }
  return live;
}

/**
 * Live `eth_chainId` must match the configured network (369 / 943).
 * Fail closed so a mis-pointed RPC cannot silently sign or report the wrong chain.
 */
export async function assertLiveRpcChainMatchesConfig(
  config: AppConfig,
): Promise<number> {
  const expected = chainIdForConfig(config);
  let live: number;
  try {
    live = await getChainId(config);
  } catch (err) {
    throw new RpcError(
      `Cannot verify RPC eth_chainId against configured ${expected} (${config.network}): ` +
        (err instanceof Error ? err.message : String(err)),
    );
  }
  return assertLiveChainIdMatchesConfig(live, config);
}

export async function getGasPrice(config: AppConfig): Promise<{
  gasPriceWei: string;
}> {
  try {
    const price = await getPublicClient(config).getGasPrice();
    return { gasPriceWei: price.toString() };
  } catch (err) {
    throw new RpcError(
      err instanceof Error ? err.message : "Failed to fetch gas price",
    );
  }
}

/**
 * Current fee market data (legacy gasPrice + EIP-1559 fields when available).
 */
export async function getFeeData(config: AppConfig): Promise<{
  gasPriceWei: string;
  maxFeePerGas: string | null;
  maxPriorityFeePerGas: string | null;
}> {
  try {
    const client = getPublicClient(config);
    const [gasPrice, fees] = await Promise.all([
      client.getGasPrice(),
      client.estimateFeesPerGas().catch(() => null),
    ]);
    return {
      gasPriceWei: gasPrice.toString(),
      maxFeePerGas:
        fees?.maxFeePerGas !== undefined && fees.maxFeePerGas !== null
          ? fees.maxFeePerGas.toString()
          : null,
      maxPriorityFeePerGas:
        fees?.maxPriorityFeePerGas !== undefined &&
        fees.maxPriorityFeePerGas !== null
          ? fees.maxPriorityFeePerGas.toString()
          : null,
    };
  } catch (err) {
    throw new RpcError(
      err instanceof Error ? err.message : "Failed to fetch fee data",
    );
  }
}

export type { Address, PublicClient };
