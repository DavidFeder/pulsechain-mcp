/**
 * Ethereum mainnet research reads. PulseChain operations are not called
 * with an Ethereum client, and these functions never sign.
 */

import {
  erc20Abi,
  formatEther,
  formatUnits,
  type PublicClient,
} from "viem";
import { ethereumReadTargets } from "../../config.js";
import {
  ETHEREUM_CHAIN_ID,
  ETHEREUM_NATIVE_DECIMALS,
  ETHEREUM_NATIVE_SYMBOL,
  explorerUiBaseFromApi,
} from "../../constants.js";
import type { AppConfig } from "../../types.js";
import { AppError, rpcErrorForChain } from "../../utils/errors.js";
import { assertAddress } from "../../utils/safety.js";
import {
  getAccountTokenTransfers,
  getAccountTxList,
  getTokenInfo,
} from "../../data/explorer.js";
import {
  ETHEREUM_RESEARCH_NOTE,
  ethereumPairByAddress,
  ethereumSameAddressFields,
  resolveEthereumToken,
} from "../../data/researchChain.js";
import { getVerifiedEthereumClient } from "../../data/rpc.js";
import { normalizeAbi, normalizeArgs } from "./operations.js";

function explorerRead(config: AppConfig) {
  const targets = ethereumReadTargets(config);
  return {
    explorerApi: targets.explorerApi,
    apiKey: targets.explorerApiKey,
    explorerEnvVar: "ETHEREUM_EXPLORER_API" as const,
  };
}

function explorerAddressUrl(explorerApi: string, address: string): string {
  return `${explorerUiBaseFromApi(explorerApi)}/address/${address}`;
}

function explorerTokenUrl(explorerApi: string, address: string): string {
  return `${explorerUiBaseFromApi(explorerApi)}/token/${address}`;
}

async function ethClient(config: AppConfig): Promise<PublicClient> {
  return getVerifiedEthereumClient(config);
}

function wrapRpc(err: unknown): Error {
  if (err instanceof AppError) return err;
  return rpcErrorForChain(
    "ethereum",
    err instanceof Error ? err.message : String(err),
  );
}

export async function ethGetBalance(config: AppConfig, address: string) {
  const addr = assertAddress(address);
  try {
    const client = await ethClient(config);
    const balance = await client.getBalance({ address: addr });
    const targets = ethereumReadTargets(config);
    return {
      address: addr,
      balanceWei: balance.toString(),
      balanceEth: formatEther(balance),
      symbol: ETHEREUM_NATIVE_SYMBOL,
      decimals: ETHEREUM_NATIVE_DECIMALS,
      chainId: ETHEREUM_CHAIN_ID,
      chain: "ethereum" as const,
      researchOnly: true,
      signing: false,
      note: ETHEREUM_RESEARCH_NOTE,
      explorer: explorerAddressUrl(targets.explorerApi, addr),
    };
  } catch (err) {
    throw wrapRpc(err);
  }
}

async function readErc20String(
  client: PublicClient,
  address: `0x${string}`,
  functionName: "name" | "symbol",
): Promise<string | undefined> {
  try {
    const value = await client.readContract({
      address,
      abi: erc20Abi,
      functionName,
    });
    const text = String(value).trim();
    return text.length > 0 ? text : undefined;
  } catch {
    return undefined;
  }
}

async function readErc20Decimals(
  client: PublicClient,
  address: `0x${string}`,
): Promise<number | undefined> {
  try {
    const value = await client.readContract({
      address,
      abi: erc20Abi,
      functionName: "decimals",
    });
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0 || n > 36) return undefined;
    return n;
  } catch {
    return undefined;
  }
}

export async function ethGetTokenBalance(
  config: AppConfig,
  owner: string,
  token: string,
) {
  const ownerAddr = assertAddress(owner);
  const resolved = resolveEthereumToken(token);
  try {
    const client = await ethClient(config);
    const [balance, name, symbol, decimalsRead] = await Promise.all([
      client.readContract({
        address: resolved.address,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [ownerAddr],
      }),
      readErc20String(client, resolved.address, "name"),
      readErc20String(client, resolved.address, "symbol"),
      readErc20Decimals(client, resolved.address),
    ]);
    const pair = ethereumPairByAddress(resolved.address);
    const decimals = decimalsRead ?? pair?.decimals ?? resolved.decimalsHint ?? 18;
    const balanceRaw = (balance as bigint).toString();
    const targets = ethereumReadTargets(config);
    return {
      owner: ownerAddr,
      token: resolved.address,
      name: name ?? pair?.asset ?? "Unknown",
      symbol: symbol ?? pair?.ethereumSymbol ?? "UNKNOWN",
      decimals,
      balanceRaw,
      balanceFormatted: formatUnits(BigInt(balanceRaw), decimals),
      chainId: ETHEREUM_CHAIN_ID,
      balanceOk: true,
      resolvedFrom: resolved.resolvedFrom,
      note: ETHEREUM_RESEARCH_NOTE,
      explorer: explorerTokenUrl(targets.explorerApi, resolved.address),
      ...ethereumSameAddressFields(resolved.address),
    };
  } catch (err) {
    throw wrapRpc(err);
  }
}

function explorerTokenFields(value: unknown): {
  name?: string;
  symbol?: string;
  decimals?: number;
} {
  if (!value || typeof value !== "object") return {};
  const row = value as Record<string, unknown>;
  const name = typeof row.name === "string" ? row.name : undefined;
  const symbol = typeof row.symbol === "string" ? row.symbol : undefined;
  const decimalsRaw = row.decimals;
  const decimals =
    typeof decimalsRaw === "number"
      ? decimalsRaw
      : typeof decimalsRaw === "string" && /^\d+$/.test(decimalsRaw)
        ? Number(decimalsRaw)
        : undefined;
  return { name, symbol, decimals };
}

export async function ethGetTokenInfo(config: AppConfig, address: string) {
  const addr = assertAddress(address);
  const targets = ethereumReadTargets(config);
  const read = explorerRead(config);
  let name: string | undefined;
  let symbol: string | undefined;
  let decimals: number | undefined;
  let rpcError: string | undefined;
  try {
    const client = await ethClient(config);
    [name, symbol, decimals] = await Promise.all([
      readErc20String(client, addr, "name"),
      readErc20String(client, addr, "symbol"),
      readErc20Decimals(client, addr),
    ]);
  } catch (err) {
    rpcError = err instanceof Error ? err.message : String(err);
  }

  let explorerMeta: ReturnType<typeof explorerTokenFields> = {};
  let explorerError: string | undefined;
  try {
    explorerMeta = explorerTokenFields(await getTokenInfo(config, addr, read));
  } catch (err) {
    explorerError = err instanceof Error ? err.message : String(err);
  }

  const pair = ethereumPairByAddress(addr);
  name = name ?? explorerMeta.name ?? pair?.asset;
  symbol = symbol ?? explorerMeta.symbol ?? pair?.ethereumSymbol;
  decimals = decimals ?? explorerMeta.decimals ?? pair?.decimals;

  if (!name && !symbol && decimals === undefined) {
    throw rpcErrorForChain(
      "ethereum",
      explorerError ??
        rpcError ??
        `No ERC-20 metadata for ${addr} from Ethereum RPC or ${targets.explorerApi}.`,
    );
  }

  return {
    address: addr,
    name: name ?? "Unknown",
    symbol: symbol ?? "UNKNOWN",
    decimals: decimals ?? 18,
    chainId: ETHEREUM_CHAIN_ID,
    source: rpcError ? "ethereum_explorer" : "ethereum_rpc",
    pulsechain_subgraph: false,
    partial: Boolean(rpcError || explorerError),
    note: ETHEREUM_RESEARCH_NOTE,
    explorer: explorerTokenUrl(targets.explorerApi, addr),
    ...(rpcError ? { rpc_error: rpcError } : {}),
    ...(explorerError ? { explorer_error: explorerError } : {}),
    ...ethereumSameAddressFields(addr),
  };
}

function serializeViemResult(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(serializeViemResult);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = serializeViemResult(v);
    }
    return out;
  }
  return value;
}

export async function ethReadContract(
  config: AppConfig,
  params: {
    address: string;
    abi: unknown;
    functionName: string;
    args?: unknown;
    blockNumber?: string;
  },
) {
  const address = assertAddress(params.address);
  const abi = normalizeAbi(params.abi);
  const args = normalizeArgs(params.args);
  try {
    const client = await ethClient(config);
    const result = await client.readContract({
      address,
      abi,
      functionName: params.functionName,
      args: args as never,
      ...(params.blockNumber
        ? { blockNumber: BigInt(params.blockNumber) }
        : {}),
    });
    return {
      address,
      functionName: params.functionName,
      args,
      result: serializeViemResult(result),
      chainId: ETHEREUM_CHAIN_ID,
      chain: "ethereum" as const,
      researchOnly: true,
      signing: false,
      note: ETHEREUM_RESEARCH_NOTE,
    };
  } catch (err) {
    throw wrapRpc(err);
  }
}

export async function ethGetBlock(config: AppConfig, blockNumber?: string) {
  try {
    const client = await ethClient(config);
    const block =
      blockNumber === undefined || blockNumber === "" || blockNumber === "latest"
        ? await client.getBlock({ blockTag: "latest" })
        : await client.getBlock({ blockNumber: BigInt(blockNumber) });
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
      transactions: Array.isArray(block.transactions)
        ? block.transactions.length
        : 0,
      chainId: ETHEREUM_CHAIN_ID,
      chain: "ethereum" as const,
      nativeSymbol: ETHEREUM_NATIVE_SYMBOL,
      researchOnly: true,
      signing: false,
      note: ETHEREUM_RESEARCH_NOTE,
    };
  } catch (err) {
    throw wrapRpc(err);
  }
}

export async function ethGetTransactionHistory(
  config: AppConfig,
  address: string,
  page = 1,
  offset = 20,
) {
  const addr = assertAddress(address);
  const targets = ethereumReadTargets(config);
  try {
    const transactions = await getAccountTxList(
      config,
      addr,
      page,
      offset,
      "desc",
      explorerRead(config),
    );
    return {
      address: addr,
      page,
      offset,
      kind: "native",
      transactions,
      chainId: ETHEREUM_CHAIN_ID,
      chain: "ethereum" as const,
      source: "explorer",
      explorer: explorerAddressUrl(targets.explorerApi, addr),
      tokenTransfersTool: "get_token_transfers",
      researchOnly: true,
      signing: false,
      note: ETHEREUM_RESEARCH_NOTE,
    };
  } catch (err) {
    throw wrapRpc(err);
  }
}

export async function ethGetTokenTransfers(
  config: AppConfig,
  address: string,
  options: {
    contractAddress?: string;
    page?: number;
    offset?: number;
  } = {},
) {
  const addr = assertAddress(address);
  const page = options.page ?? 1;
  const offset = options.offset ?? 20;
  const contractAddress = options.contractAddress
    ? assertAddress(options.contractAddress)
    : undefined;
  const targets = ethereumReadTargets(config);
  try {
    const transfers = await getAccountTokenTransfers(config, addr, {
      contractAddress,
      page,
      offset,
      ...explorerRead(config),
    });
    return {
      address: addr,
      page,
      offset,
      kind: "token",
      contractAddress,
      transfers,
      chainId: ETHEREUM_CHAIN_ID,
      chain: "ethereum" as const,
      source: "explorer",
      explorer: contractAddress
        ? explorerTokenUrl(targets.explorerApi, contractAddress)
        : explorerAddressUrl(targets.explorerApi, addr),
      researchOnly: true,
      signing: false,
      note: ETHEREUM_RESEARCH_NOTE,
      ...ethereumSameAddressFields(contractAddress ?? addr),
    };
  } catch (err) {
    throw wrapRpc(err);
  }
}
