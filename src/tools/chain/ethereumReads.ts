/**
 * Ethereum mainnet research reads. PulseChain operations are not called
 * with an Ethereum client, and these functions never sign.
 */

import {
  erc20Abi,
  formatEther,
  formatUnits,
  type Hex,
  type PublicClient,
} from "viem";
import { mainnet } from "viem/chains";
import { ethereumReadTargets } from "../../config.js";
import {
  ETHEREUM_CHAIN_ID,
  ETHEREUM_NATIVE_DECIMALS,
  ETHEREUM_NATIVE_SYMBOL,
  explorerUiBaseFromApi,
} from "../../constants.js";
import type { AppConfig } from "../../types.js";
import { AppError, rpcErrorForChain, TimeoutError } from "../../utils/errors.js";
import { assertAddress } from "../../utils/safety.js";
import {
  getAccountTokenTransfers,
  getAccountTxList,
  getContractCreation,
  getContractSourceCode,
  getTokenInfo,
} from "../../data/explorer.js";
import {
  ETHEREUM_EP_GUIDANCE,
  ETHEREUM_RESEARCH_NOTE,
  SAME_ADDRESS_DISTINCTION,
  ethereumPairByAddress,
  ethereumPortfolioDefaults,
  ethereumSameAddressFields,
  resolveEthereumToken,
} from "../../data/researchChain.js";
import { getVerifiedEthereumClient } from "../../data/rpc.js";
import { normalizeAbi, normalizeArgs } from "./operations.js";

export function ethereumExplorerRead(config: AppConfig) {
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

const TRANSIENT_RPC =
  /timeout|timed out|abort|429|502|503|504|fetch failed|econn|enotfound|network|all rpc endpoints failed/i;

function wrapRpc(err: unknown, config: AppConfig): Error {
  if (err instanceof AppError && !(err instanceof TimeoutError)) return err;
  const configured = config.ethereumConfigured === true;
  const message = err instanceof Error ? err.message : String(err);
  const transient = TRANSIENT_RPC.test(message) || err instanceof TimeoutError;
  if (!configured) {
    return rpcErrorForChain(
      "ethereum",
      `Ethereum RPC is not configured (ETHEREUM_RPC_URLS and ETHEREUM_RPC_URL are unset) and the public defaults failed${transient ? " (transient)" : ""}: ${message}`,
    );
  }
  return rpcErrorForChain(
    "ethereum",
    transient
      ? `Ethereum RPC transient failure on the configured ETHEREUM_RPC_URLS list: ${message}`
      : `Ethereum RPC request failed on the configured ETHEREUM_RPC_URLS list: ${message}`,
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
    throw wrapRpc(err, config);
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

async function readErc20TotalSupply(
  client: PublicClient,
  address: `0x${string}`,
): Promise<bigint | undefined> {
  try {
    const value = await client.readContract({
      address,
      abi: erc20Abi,
      functionName: "totalSupply",
    });
    return typeof value === "bigint" ? value : undefined;
  } catch {
    return undefined;
  }
}

function explorerTotalSupply(value: unknown): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  const row = value as Record<string, unknown>;
  const raw = row.totalSupply ?? row.total_supply;
  if (typeof raw === "bigint" && raw >= 0n) return raw.toString();
  if (typeof raw === "string" && /^\d+$/.test(raw)) return raw;
  return undefined;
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
    throw wrapRpc(err, config);
  }
}

function assembleEthereumToken(input: {
  owner: `0x${string}`;
  address: `0x${string}`;
  resolvedFrom: "address" | "symbol" | "default";
  balanceRaw: string;
  balanceOk: boolean;
  name?: string;
  symbol?: string;
  decimals?: number;
}) {
  const pair = ethereumPairByAddress(input.address);
  const decimals = input.decimals ?? pair?.decimals ?? 18;
  return {
    owner: input.owner,
    token: input.address,
    name: input.name ?? pair?.asset ?? "Unknown",
    symbol: input.symbol ?? pair?.ethereumSymbol ?? "UNKNOWN",
    decimals,
    balanceRaw: input.balanceOk ? input.balanceRaw : "0",
    balanceFormatted: formatUnits(
      BigInt(input.balanceOk ? input.balanceRaw : "0"),
      decimals,
    ),
    balanceOk: input.balanceOk,
    kind: "erc20" as const,
    resolvedFrom: input.resolvedFrom,
    ...(input.balanceOk ? {} : { balanceError: "balance_read_failed" as const }),
    ...ethereumSameAddressFields(input.address),
  };
}

/**
 * Native ETH plus Ethereum-original ERC-20 balances.
 * Default list is DAI, HEX, USDC, USDT, WETH, and WBTC. No signing.
 */
export async function ethGetPortfolio(
  config: AppConfig,
  owner: string,
  tokens?: string[],
  includeNative = true,
) {
  const ownerAddr = assertAddress(owner);
  const resolved =
    tokens && tokens.length > 0
      ? tokens.map((token) => resolveEthereumToken(token))
      : ethereumPortfolioDefaults().map((token) => ({
          address: token.address,
          resolvedFrom: "default" as const,
          symbol: token.symbol,
          decimalsHint: token.decimals,
        }));
  const unique = [
    ...new Map(resolved.map((token) => [token.address.toLowerCase(), token])).values(),
  ];
  try {
    const client = await ethClient(config);
    const nativeBalance = includeNative
      ? await client.getBalance({ address: ownerAddr })
      : null;
    let rows: ReturnType<typeof assembleEthereumToken>[] | undefined;
    try {
      const results = await client.multicall({
        allowFailure: true,
        contracts: unique.flatMap((token) => [
          {
            address: token.address,
            abi: erc20Abi,
            functionName: "balanceOf" as const,
            args: [ownerAddr] as const,
          },
          {
            address: token.address,
            abi: erc20Abi,
            functionName: "decimals" as const,
          },
          {
            address: token.address,
            abi: erc20Abi,
            functionName: "symbol" as const,
          },
          {
            address: token.address,
            abi: erc20Abi,
            functionName: "name" as const,
          },
        ]),
      });
      rows = unique.map((token, index) => {
        const base = index * 4;
        const balance = results[base];
        const decimals = results[base + 1];
        const symbol = results[base + 2];
        const name = results[base + 3];
        const balanceOk = balance?.status === "success";
        return assembleEthereumToken({
          owner: ownerAddr,
          address: token.address,
          resolvedFrom: token.resolvedFrom,
          balanceRaw: balanceOk ? (balance.result as bigint).toString() : "0",
          balanceOk,
          decimals:
            decimals?.status === "success" ? Number(decimals.result) : token.decimalsHint,
          symbol:
            symbol?.status === "success" ? String(symbol.result) : token.symbol,
          name: name?.status === "success" ? String(name.result) : undefined,
        });
      });
    } catch {
      rows = undefined;
    }
    if (rows?.some((row) => row.balanceOk === false)) {
      rows = undefined;
    }
    if (!rows) {
      rows = [];
      for (const token of unique) {
        try {
          const [balance, name, symbol, decimals] = await Promise.all([
            client.readContract({
              address: token.address,
              abi: erc20Abi,
              functionName: "balanceOf",
              args: [ownerAddr],
            }),
            readErc20String(client, token.address, "name"),
            readErc20String(client, token.address, "symbol"),
            readErc20Decimals(client, token.address),
          ]);
          rows.push(
            assembleEthereumToken({
              owner: ownerAddr,
              address: token.address,
              resolvedFrom: token.resolvedFrom,
              balanceRaw: (balance as bigint).toString(),
              balanceOk: true,
              name,
              symbol,
              decimals: decimals ?? token.decimalsHint,
            }),
          );
        } catch {
          rows.push(
            assembleEthereumToken({
              owner: ownerAddr,
              address: token.address,
              resolvedFrom: token.resolvedFrom,
              balanceRaw: "0",
              balanceOk: false,
              symbol: token.symbol,
              decimals: token.decimalsHint,
            }),
          );
        }
      }
    }
    return {
      owner: ownerAddr,
      chain: "ethereum" as const,
      chainId: ETHEREUM_CHAIN_ID,
      researchOnly: true,
      signing: false,
      native: nativeBalance
        ? {
            kind: "native" as const,
            symbol: ETHEREUM_NATIVE_SYMBOL,
            decimals: ETHEREUM_NATIVE_DECIMALS,
            balanceWei: nativeBalance.toString(),
            balanceFormatted: formatEther(nativeBalance),
            address: ownerAddr,
          }
        : null,
      tokens: rows,
      tokenCount: rows.length,
      identity_note: `${SAME_ADDRESS_DISTINCTION} ${ETHEREUM_EP_GUIDANCE}`,
      note: ETHEREUM_RESEARCH_NOTE,
    };
  } catch (err) {
    throw wrapRpc(err, config);
  }
}

export async function ethGetTokenAllowance(
  config: AppConfig,
  token: string,
  owner: string,
  spender: string,
) {
  const tokenResolved = resolveEthereumToken(token);
  const ownerAddr = assertAddress(owner);
  const spenderAddr = assertAddress(spender);
  try {
    const client = await ethClient(config);
    const allowance = await client.readContract({
      address: tokenResolved.address,
      abi: erc20Abi,
      functionName: "allowance",
      args: [ownerAddr, spenderAddr],
    });
    const decimals =
      (await readErc20Decimals(client, tokenResolved.address)) ??
      tokenResolved.decimalsHint ??
      null;
    return {
      token: tokenResolved.address,
      owner: ownerAddr,
      spender: spenderAddr,
      allowanceRaw: allowance.toString(),
      decimals,
      allowanceFormatted:
        decimals === null ? null : formatUnits(allowance, decimals),
      resolvedFrom: tokenResolved.resolvedFrom,
      ...ethereumSameAddressFields(tokenResolved.address),
      note: `ERC-20 allowance on Ethereum mainnet. Nothing is approved or sent. ${ETHEREUM_RESEARCH_NOTE}`,
    };
  } catch (err) {
    throw wrapRpc(err, config);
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

function creationRecord(raw: unknown): {
  contract_creator: string | null;
  creation_tx_hash: string | null;
} {
  const empty = { contract_creator: null, creation_tx_hash: null };
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const row = list[0];
  if (!row || typeof row !== "object") return empty;
  const record = row as Record<string, unknown>;
  const creator = record.contractCreator ?? record.creatorAddress ?? record.creator;
  const tx = record.txHash ?? record.hash;
  return {
    contract_creator:
      typeof creator === "string" && creator.trim() !== "" ? creator : null,
    creation_tx_hash:
      typeof tx === "string" && /^0x[a-fA-F0-9]{64}$/.test(tx) ? tx : null,
  };
}

function softVerificationFields(source: unknown): {
  verified: boolean;
  contract_name: string | null;
  compiler_version: string | null;
  proxy: string | null;
  implementation: string | null;
} {
  const empty = {
    verified: false,
    contract_name: null,
    compiler_version: null,
    proxy: null,
    implementation: null,
  };
  if (!source) return empty;
  const row = Array.isArray(source) ? source[0] : source;
  if (!row || typeof row !== "object") return empty;
  const record = row as Record<string, unknown>;
  const sourceText = record.SourceCode;
  const verified = Boolean(sourceText && String(sourceText).length > 2);
  return {
    verified,
    contract_name:
      typeof record.ContractName === "string" && record.ContractName.trim() !== ""
        ? record.ContractName
        : null,
    compiler_version:
      typeof record.CompilerVersion === "string" && record.CompilerVersion.trim() !== ""
        ? record.CompilerVersion
        : null,
    proxy: typeof record.Proxy === "string" ? record.Proxy : null,
    implementation:
      typeof record.Implementation === "string" && record.Implementation.trim() !== ""
        ? record.Implementation
        : null,
  };
}

export async function ethGetTokenInfo(config: AppConfig, address: string) {
  const addr = assertAddress(address);
  const targets = ethereumReadTargets(config);
  const read = ethereumExplorerRead(config);
  let name: string | undefined;
  let symbol: string | undefined;
  let decimals: number | undefined;
  let rpcSupply: bigint | undefined;
  let rpcError: string | undefined;
  try {
    const client = await ethClient(config);
    [name, symbol, decimals, rpcSupply] = await Promise.all([
      readErc20String(client, addr, "name"),
      readErc20String(client, addr, "symbol"),
      readErc20Decimals(client, addr),
      readErc20TotalSupply(client, addr),
    ]);
  } catch (err) {
    rpcError = err instanceof Error ? err.message : String(err);
  }

  let explorerMeta: ReturnType<typeof explorerTokenFields> = {};
  let explorerSupply: string | undefined;
  let explorerError: string | undefined;
  try {
    const explorerBody = await getTokenInfo(config, addr, read);
    explorerMeta = explorerTokenFields(explorerBody);
    explorerSupply = explorerTotalSupply(explorerBody);
  } catch (err) {
    explorerError = err instanceof Error ? err.message : String(err);
  }

  let verification: ReturnType<typeof softVerificationFields>;
  try {
    const source = await getContractSourceCode(config, addr, read);
    verification = softVerificationFields(source);
  } catch {
    verification = softVerificationFields(null);
  }

  let creation: ReturnType<typeof creationRecord>;
  try {
    creation = creationRecord(await getContractCreation(config, addr, read));
  } catch {
    creation = { contract_creator: null, creation_tx_hash: null };
  }

  const decimalsKnown = decimals !== undefined;
  const totalSupplyRaw =
    rpcSupply !== undefined ? rpcSupply.toString() : (explorerSupply ?? null);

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
    total_supply_raw: totalSupplyRaw,
    total_supply_formatted:
      totalSupplyRaw !== null && decimalsKnown
        ? formatUnits(BigInt(totalSupplyRaw), decimals as number)
        : null,
    total_supply_source:
      rpcSupply !== undefined ? "rpc" : explorerSupply !== undefined ? "explorer" : null,
    ...verification,
    ...creation,
    chainId: ETHEREUM_CHAIN_ID,
    source: rpcError ? "ethereum_explorer" : "ethereum_rpc",
    pulsechain_subgraph: false,
    partial: Boolean(rpcError || explorerError),
    note: `${ETHEREUM_RESEARCH_NOTE} verified is a soft explorer source-code hint; SourceCode and ABI bodies are not returned. contract_creator and creation_tx_hash are the public creation record. A missing record stays null.`,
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
    throw wrapRpc(err, config);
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
    throw wrapRpc(err, config);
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
      ethereumExplorerRead(config),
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
    throw wrapRpc(err, config);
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
      ...ethereumExplorerRead(config),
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
    throw wrapRpc(err, config);
  }
}

/** Inclusive window when the caller omits fromBlock. */
const ETH_LOG_DEFAULT_SPAN = 99n;
/** Hard cap so eth_getLogs cannot scan unbounded history. */
export const ETH_LOG_MAX_SPAN = 5_000n;
export const ETH_LOG_MAX_RESULTS = 200;

export function parseEthereumBlockTag(
  value: string | number | undefined,
  latest: bigint,
): bigint {
  if (value === undefined || value === "" || value === "latest") return latest;
  if (value === "earliest") return 0n;
  if (value === "pending") return latest;
  const text = String(value).trim();
  if (/^0x[0-9a-fA-F]+$/.test(text)) return BigInt(text);
  if (/^\d+$/.test(text)) return BigInt(text);
  throw new AppError(
    `Invalid Ethereum block "${value}". Use a decimal number, 0x hex, or latest.`,
    "VALIDATION_ERROR",
  );
}

/**
 * Resolve an eth_getLogs window. Omitted bounds become the last 100 blocks.
 * A span above ETH_LOG_MAX_SPAN is rejected before the RPC call.
 */
export function ethereumLogBounds(
  latest: bigint,
  fromRaw?: string | number,
  toRaw?: string | number,
): { fromBlock: bigint; toBlock: bigint } {
  const toBlock = parseEthereumBlockTag(toRaw, latest);
  const fromBlock =
    fromRaw === undefined || fromRaw === ""
      ? toBlock > ETH_LOG_DEFAULT_SPAN
        ? toBlock - ETH_LOG_DEFAULT_SPAN
        : 0n
      : parseEthereumBlockTag(fromRaw, latest);
  if (fromBlock > toBlock) {
    throw new AppError(
      "fromBlock is after toBlock. Narrow the Ethereum log range.",
      "VALIDATION_ERROR",
    );
  }
  const span = toBlock - fromBlock;
  if (span > ETH_LOG_MAX_SPAN) {
    throw new AppError(
      `Ethereum eth_getLogs range is ${span.toString()} blocks. The maximum is ${ETH_LOG_MAX_SPAN.toString()}. Pass a tighter fromBlock and toBlock.`,
      "VALIDATION_ERROR",
    );
  }
  return { fromBlock, toBlock };
}

function normalizeTopics(
  topics: unknown,
  topic0?: string,
): (Hex | null)[] | undefined {
  const source = Array.isArray(topics)
    ? topics
    : topic0
      ? [topic0]
      : undefined;
  if (!source || source.length === 0) return undefined;
  if (source.length > 4) {
    throw new AppError(
      "Ethereum eth_getLogs accepts at most 4 topics.",
      "VALIDATION_ERROR",
    );
  }
  return source.map((topic) => {
    if (topic === null || topic === "") return null;
    const text = String(topic);
    if (!/^0x[0-9a-fA-F]*$/.test(text)) {
      throw new AppError(
        `Invalid log topic "${text}". Use 0x-prefixed hex or null.`,
        "VALIDATION_ERROR",
      );
    }
    return text as Hex;
  });
}

export async function ethGetLogs(
  config: AppConfig,
  params: {
    address?: string;
    topics?: unknown;
    topic0?: string;
    fromBlock?: string | number;
    toBlock?: string | number;
    limit?: number;
  },
) {
  const address = params.address ? assertAddress(params.address) : undefined;
  const topics = normalizeTopics(params.topics, params.topic0);
  const limit = Math.min(
    Math.max(params.limit ?? 50, 1),
    ETH_LOG_MAX_RESULTS,
  );
  try {
    const client = await ethClient(config);
    const latest = await client.getBlockNumber();
    const { fromBlock, toBlock } = ethereumLogBounds(
      latest,
      params.fromBlock,
      params.toBlock,
    );
    const logs = await client.getLogs({
      ...(address ? { address } : {}),
      fromBlock,
      toBlock,
      ...(topics ? { topics: topics as never } : {}),
    });
    const truncated = logs.length > limit;
    const page = logs.slice(0, limit).map((log) => {
      const data = log.data.length > 514 ? `${log.data.slice(0, 514)}…` : log.data;
      return {
        address: log.address,
        topics: [...log.topics],
        data,
        blockNumber: log.blockNumber?.toString() ?? null,
        transactionHash: log.transactionHash,
        logIndex: log.logIndex,
      };
    });
    return {
      logs: page,
      count: page.length,
      truncated,
      limit,
      fromBlock: fromBlock.toString(),
      toBlock: toBlock.toString(),
      chainId: ETHEREUM_CHAIN_ID,
      chain: "ethereum" as const,
      source: "eth_getLogs",
      researchOnly: true,
      signing: false,
      note:
        "eth_getLogs on Ethereum mainnet. Ranges wider than 5000 blocks are refused. " +
        ETHEREUM_RESEARCH_NOTE,
    };
  } catch (err) {
    throw wrapRpc(err, config);
  }
}

function summarizeReceipt(receipt: {
  transactionHash: string;
  status: string;
  blockNumber: bigint;
  blockHash: string;
  from: string;
  to?: string | null;
  gasUsed: bigint;
  effectiveGasPrice: bigint;
  contractAddress?: string | null;
  logs: readonly unknown[];
}): Record<string, unknown> {
  return {
    transactionHash: receipt.transactionHash,
    status: receipt.status,
    blockNumber: receipt.blockNumber.toString(),
    blockHash: receipt.blockHash,
    from: receipt.from,
    to: receipt.to ?? null,
    gasUsed: receipt.gasUsed.toString(),
    effectiveGasPrice: receipt.effectiveGasPrice.toString(),
    contractAddress: receipt.contractAddress ?? null,
    logsCount: receipt.logs.length,
  };
}

export async function ethGetTransaction(config: AppConfig, hash: string) {
  const txHash = hash as Hex;
  if (!/^0x[a-fA-F0-9]{64}$/.test(txHash)) {
    throw new AppError("hash must be a 0x transaction hash.", "VALIDATION_ERROR");
  }
  try {
    const client = await ethClient(config);
    const tx = await client.getTransaction({ hash: txHash });
    const input =
      tx.input.length > 4096 ? `${tx.input.slice(0, 4096)}…` : tx.input;
    let receipt: Record<string, unknown> | null = null;
    try {
      receipt = summarizeReceipt(
        await client.getTransactionReceipt({ hash: txHash }),
      );
    } catch {
      receipt = null;
    }
    const status =
      receipt === null
        ? tx.blockNumber
          ? "unknown"
          : "pending"
        : receipt.status === "success"
          ? "success"
          : receipt.status === "reverted"
            ? "reverted"
            : String(receipt.status ?? "unknown");
    return {
      transaction: {
        hash: tx.hash,
        from: tx.from,
        to: tx.to,
        value: tx.value.toString(),
        nonce: tx.nonce,
        gas: tx.gas.toString(),
        gasPrice: tx.gasPrice?.toString(),
        maxFeePerGas: tx.maxFeePerGas?.toString(),
        maxPriorityFeePerGas: tx.maxPriorityFeePerGas?.toString(),
        input,
        inputTruncated: tx.input.length > 4096,
        blockNumber: tx.blockNumber?.toString() ?? null,
        blockHash: tx.blockHash,
        transactionIndex: tx.transactionIndex,
        type: tx.type,
        chainId: tx.chainId,
      },
      receipt,
      status,
      chainId: ETHEREUM_CHAIN_ID,
      chain: "ethereum" as const,
      researchOnly: true,
      signing: false,
      note: ETHEREUM_RESEARCH_NOTE,
    };
  } catch (err) {
    throw wrapRpc(err, config);
  }
}

export async function ethGetGasInfo(
  config: AppConfig,
  feeHistoryBlocks?: number,
) {
  const blockCount = Math.min(Math.max(feeHistoryBlocks ?? 4, 1), 10);
  try {
    const client = await ethClient(config);
    const [block, gasPrice] = await Promise.all([
      client.getBlock({ blockTag: "latest" }),
      client.getGasPrice(),
    ]);
    let maxFeePerGas: string | null = null;
    let maxPriorityFeePerGas: string | null = null;
    try {
      const fees = await client.estimateFeesPerGas();
      maxFeePerGas = fees.maxFeePerGas?.toString() ?? null;
      maxPriorityFeePerGas = fees.maxPriorityFeePerGas?.toString() ?? null;
    } catch {
      maxFeePerGas = null;
      maxPriorityFeePerGas = null;
    }
    let feeHistory: Record<string, unknown> | null = null;
    let feeHistoryError: string | undefined;
    try {
      const history = await client.getFeeHistory({
        blockCount,
        rewardPercentiles: [50],
      });
      feeHistory = {
        oldestBlock: history.oldestBlock.toString(),
        baseFeePerGas: history.baseFeePerGas.map((value) => value.toString()),
        reward: history.reward?.map((row) => row.map((value) => value.toString())) ?? [],
        gasUsedRatio: history.gasUsedRatio,
      };
    } catch (err) {
      feeHistoryError = err instanceof Error ? err.message : String(err);
    }
    return {
      gasPriceWei: gasPrice.toString(),
      gasPriceGwei: formatUnits(gasPrice, 9),
      baseFeePerGas: block.baseFeePerGas?.toString() ?? null,
      maxFeePerGas,
      maxPriorityFeePerGas,
      feeHistory,
      ...(feeHistoryError ? { feeHistoryError } : {}),
      chainId: ETHEREUM_CHAIN_ID,
      chain: "ethereum" as const,
      researchOnly: true,
      signing: false,
      note: `Current base fee, priority fee, and gas price, plus up to ${blockCount} blocks of eth_feeHistory. ${ETHEREUM_RESEARCH_NOTE}`,
    };
  } catch (err) {
    throw wrapRpc(err, config);
  }
}

export async function ethEstimateGas(
  config: AppConfig,
  params: {
    to?: string;
    from?: string;
    data?: string;
    value?: string;
  },
) {
  if (params.data !== undefined && !/^0x[0-9a-fA-F]*$/.test(params.data)) {
    throw new AppError("data must be 0x-prefixed hex.", "VALIDATION_ERROR");
  }
  try {
    const client = await ethClient(config);
    const gas = await client.estimateGas({
      ...(params.to ? { to: assertAddress(params.to) } : {}),
      ...(params.from ? { account: assertAddress(params.from) } : {}),
      ...(params.data ? { data: params.data as Hex } : {}),
      ...(params.value !== undefined ? { value: BigInt(params.value) } : {}),
    });
    return {
      gasEstimate: gas.toString(),
      chainId: ETHEREUM_CHAIN_ID,
      chain: "ethereum" as const,
      researchOnly: true,
      signing: false,
      method: "eth_estimateGas",
      note: `eth_estimateGas only. Nothing is signed or sent. ${ETHEREUM_RESEARCH_NOTE}`,
    };
  } catch (err) {
    throw wrapRpc(err, config);
  }
}

/** Canonical Ethereum Multicall3. viem's mainnet chain uses this deployment. */
export const ETHEREUM_MULTICALL3 = mainnet.contracts.multicall3.address;
export const ETH_MULTICALL_MAX = 20;

export async function ethMulticall(
  config: AppConfig,
  calls: Array<{
    address: string;
    abi: unknown;
    functionName: string;
    args?: unknown;
  }>,
) {
  if (calls.length === 0) {
    throw new AppError(
      "Ethereum multicall needs at least one call.",
      "VALIDATION_ERROR",
    );
  }
  if (calls.length > ETH_MULTICALL_MAX) {
    throw new AppError(
      `Ethereum multicall accepts at most ${ETH_MULTICALL_MAX} calls.`,
      "VALIDATION_ERROR",
    );
  }
  try {
    const client = await ethClient(config);
    const results = await client.multicall({
      allowFailure: true,
      contracts: calls.map((call) => ({
        address: assertAddress(call.address),
        abi: normalizeAbi(call.abi),
        functionName: call.functionName,
        args: normalizeArgs(call.args) as never,
      })),
    });
    return {
      multicall3: ETHEREUM_MULTICALL3,
      count: results.length,
      results: results.map((row, index) =>
        row.status === "success"
          ? {
              index,
              status: "success" as const,
              result: serializeViemResult(row.result),
            }
          : {
              index,
              status: "failure" as const,
              error:
                row.error instanceof Error
                  ? row.error.message
                  : String(row.error),
            },
      ),
      chainId: ETHEREUM_CHAIN_ID,
      chain: "ethereum" as const,
      researchOnly: true,
      signing: false,
      note: `Read-only Multicall3 batch (max ${ETH_MULTICALL_MAX}). ${ETHEREUM_RESEARCH_NOTE}`,
    };
  } catch (err) {
    throw wrapRpc(err, config);
  }
}
