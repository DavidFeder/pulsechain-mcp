/**
 * Ethereum mainnet research for explorer-backed analytics.
 * PulseChain handlers do not call this module. Nothing here signs.
 */

import { formatEther, getAddress, isAddressEqual, type Address, type Hex, type PublicClient } from "viem";
import { ethereumReadTargets } from "../../config.js";
import { ETHEREUM_CHAIN_ID, ETHEREUM_NATIVE_DECIMALS, ETHEREUM_NATIVE_SYMBOL } from "../../constants.js";
import {
  getAccountInternalTxs,
  getAccountTokenList,
  getAccountTokenTransfers,
  getAccountTxList,
  getContractAbi,
  getContractCreation,
  getContractSourceCode,
  getTokenHolders,
  getTokenHoldersModule,
  getTokenInfo,
  getTokenInfoV2,
  getTokenSupply,
  type TokenHolderItem,
} from "../../data/explorer.js";
import { countNonZeroSuccessfulBalances } from "../../data/multicall.js";
import {
  ETHEREUM_EP_GUIDANCE,
  ETHEREUM_RESEARCH_NOTE,
  SAME_ADDRESS_DISTINCTION,
  ethereumPairByAddress,
  ethereumPortfolioDefaults,
  ethereumSameAddressFields,
  resolveEthereumToken,
} from "../../data/researchChain.js";
import { getDexScreenerTokens } from "../../data/dexscreener.js";
import { getVerifiedEthereumClient } from "../../data/rpc.js";
import type { AppConfig } from "../../types.js";
import { AppError } from "../../utils/errors.js";
import { assertAddress } from "../../utils/safety.js";
import {
  GET_OWNER_ABI,
  OWNER_ABI,
  ZERO_ADDRESS,
  bucketHoldersByLeague,
  computeSafetyScore,
  scanSuspiciousPatterns,
  tierForUsd,
} from "./helpers.js";
import { ethereumExplorerRead, ethGetBalance, ethGetPortfolio } from "../chain/ethereumReads.js";
import {
  buildFundingNodes,
  computeAddressAge,
  computeHolderRank,
  earliestTxTimestamp,
  inferFirstFunder,
  scoreAddressRisk,
  txTimestamp,
  type ExplorerTxLike,
  type HolderLike,
} from "./advanced-helpers.js";

const IDENTITY = `${SAME_ADDRESS_DISTINCTION} ${ETHEREUM_EP_GUIDANCE}`;

function asTxArray(raw: unknown): ExplorerTxLike[] {
  return Array.isArray(raw) ? (raw as ExplorerTxLike[]) : [];
}

function asHolderArray(raw: unknown): HolderLike[] {
  if (!Array.isArray(raw)) return [];
  return raw as HolderLike[];
}

function stamp(address: string): Record<string, unknown> {
  return {
    chain: "ethereum" as const,
    chainId: ETHEREUM_CHAIN_ID,
    researchOnly: true,
    signing: false,
    identity_note: IDENTITY,
    note: ETHEREUM_RESEARCH_NOTE,
    ...ethereumSameAddressFields(address),
  };
}

export async function ethCheckAddressRisk(
  config: AppConfig,
  addressInput: string,
  sampleSize = 40,
) {
  const address = assertAddress(addressInput);
  const read = ethereumExplorerRead(config);
  const [recentDesc, earliestAsc, creation] = await Promise.all([
    getAccountTxList(config, address, 1, sampleSize, "desc", read),
    getAccountTxList(config, address, 1, Math.min(sampleSize, 20), "asc", read),
    getContractCreation(config, address, read).catch(() => null),
  ]);
  const recent = asTxArray(recentDesc);
  const earliest = asTxArray(earliestAsc);
  const earliestTs = earliestTxTimestamp(earliest) ?? earliestTxTimestamp(recent);
  const failedTxCount = recent.filter((tx) => tx.isError === "1").length;
  const contractCreations = recent.filter(
    (tx) => (!tx.to || tx.to === "") && tx.contractAddress && tx.contractAddress !== "",
  ).length;
  const uniqueFunders = new Set<string>();
  const addrLower = address.toLowerCase();
  for (const tx of [...earliest, ...recent]) {
    const to = (tx.to ?? "").toLowerCase();
    const from = (tx.from ?? "").toLowerCase();
    if (to === addrLower && from && from !== addrLower) uniqueFunders.add(from);
  }
  const first = inferFirstFunder(address, earliest);
  const isContract =
    (Array.isArray(creation) && creation.length > 0) ||
    (creation !== null && typeof creation === "object" && !Array.isArray(creation));
  const scored = scoreAddressRisk({
    address,
    isContract: Boolean(isContract),
    earliestTxTs: earliestTs,
    txCountSample: recent.length,
    failedTxCount,
    uniqueFunders: [...uniqueFunders],
    firstFunder: first.funder,
    contractCreations,
  });
  const pair = ethereumPairByAddress(address);
  return {
    address,
    ...scored,
    age: computeAddressAge(earliestTs),
    firstFunder: first,
    sample: {
      recentTxCount: recent.length,
      failedTxCount,
      contractCreations,
      uniqueFunderCount: uniqueFunders.size,
    },
    knownLabel: pair
      ? {
          name: pair.ethereumSymbol,
          category: "ethereum_original",
          note: pair.guidance,
        }
      : null,
    contractCreation: creation,
    ...stamp(address),
  };
}

function summarizeSource(source: unknown): Record<string, unknown> | null {
  if (!source) return null;
  const row = Array.isArray(source) ? source[0] : source;
  if (!row || typeof row !== "object") return null;
  const record = row as Record<string, unknown>;
  return {
    contractName: record.ContractName ?? record.contractName ?? null,
    compilerVersion: record.CompilerVersion ?? null,
    optimizationUsed: record.OptimizationUsed ?? null,
    proxy: record.Proxy ?? null,
    isVerified: Boolean(record.SourceCode && String(record.SourceCode).length > 2),
  };
}

async function deployerReport(
  config: AppConfig,
  contractAddress: string,
  creator: string,
  meta: { txHash?: string; sampleSize: number; method: string },
) {
  const read = ethereumExplorerRead(config);
  const creatorAddr = assertAddress(creator);
  const [recent, earliest] = await Promise.all([
    getAccountTxList(config, creatorAddr, 1, meta.sampleSize, "desc", read),
    getAccountTxList(config, creatorAddr, 1, 20, "asc", read),
  ]);
  const recentTxs = asTxArray(recent);
  const earliestTxs = asTxArray(earliest);
  const earliestTs = earliestTxTimestamp(earliestTxs) ?? earliestTxTimestamp(recentTxs);
  const deployments = recentTxs.filter(
    (tx) => (!tx.to || tx.to === "") && tx.contractAddress && String(tx.contractAddress).length >= 42,
  );
  const failed = recentTxs.filter((tx) => tx.isError === "1").length;
  const otherContracts = deployments
    .map((tx) => ({
      contractAddress: tx.contractAddress,
      txHash: tx.hash,
      timestamp: txTimestamp(tx) ?? null,
    }))
    .filter(
      (row) => (row.contractAddress ?? "").toLowerCase() !== contractAddress.toLowerCase(),
    );
  const risk = scoreAddressRisk({
    address: creatorAddr,
    isContract: false,
    earliestTxTs: earliestTs,
    txCountSample: recentTxs.length,
    failedTxCount: failed,
    uniqueFunders: [],
    firstFunder: inferFirstFunder(creatorAddr, earliestTxs).funder,
    contractCreations: deployments.length,
  });
  return {
    contractAddress,
    creator: creatorAddr,
    creationTxHash: meta.txHash ?? null,
    age: computeAddressAge(earliestTs),
    sample: {
      txCount: recentTxs.length,
      failedTxCount: failed,
      deploymentsInSample: deployments.length,
    },
    otherDeployments: otherContracts.slice(0, 20),
    reputation: {
      riskScore: risk.riskScore,
      riskLevel: risk.riskLevel,
      signals: risk.signals,
      summary:
        deployments.length >= 5 && computeAddressAge(earliestTs).young
          ? "Elevated: young multi-deployer pattern in sample"
          : deployments.length >= 1
            ? "Deployer has contract creation activity in sample"
            : "Limited creation activity in recent sample",
    },
    confidence: risk.confidence,
    method: meta.method,
    caveats: [
      "Outcomes (rug vs legit) are not labeled without an external curated list.",
      "Sample is recent-page limited; historical deploy count may be higher.",
      "PulseChain known-contract labels are not applied on Ethereum.",
    ],
    ...stamp(contractAddress),
  };
}

export async function ethDeployerReputation(
  config: AppConfig,
  contractInput: string,
  sampleSize = 50,
) {
  const contractAddress = assertAddress(contractInput);
  const read = ethereumExplorerRead(config);
  let creationRaw: unknown;
  let creationError: string | null = null;
  try {
    creationRaw = await getContractCreation(config, contractAddress, read);
  } catch (err) {
    creationError = err instanceof Error ? err.message : "getcontractcreation failed";
    creationRaw = null;
  }
  const creationList = Array.isArray(creationRaw)
    ? creationRaw
    : creationRaw
      ? [creationRaw]
      : [];
  const creation = creationList[0] as
    | {
        contractCreator?: string;
        creatorAddress?: string;
        txHash?: string;
      }
    | undefined;
  const creator = creation?.contractCreator ?? creation?.creatorAddress ?? null;
  if (!creator) {
    let txs: ExplorerTxLike[] = [];
    let txlistError: string | null = null;
    try {
      txs = asTxArray(await getAccountTxList(config, contractAddress, 1, 5, "asc", read));
    } catch (err) {
      txlistError = err instanceof Error ? err.message : "txlist fallback failed";
    }
    const fromTx = txs.find(
      (tx) => (tx.contractAddress ?? "").toLowerCase() === contractAddress.toLowerCase(),
    );
    const fallbackCreator = fromTx?.from ?? null;
    if (!fallbackCreator) {
      return {
        contractAddress,
        creator: null,
        reputation: null,
        confidence: "low",
        method: "getcontractcreation + txlist fallback; creator not found on the Ethereum explorer",
        explorer_errors: [creationError, txlistError].filter(Boolean),
        partial: true,
        ...stamp(contractAddress),
      };
    }
    return deployerReport(config, contractAddress, fallbackCreator, {
      txHash: fromTx?.hash,
      sampleSize,
      method: creationError
        ? `txlist fallback (getcontractcreation: ${creationError})`
        : "txlist contractAddress match fallback",
    });
  }
  let source: unknown;
  try {
    source = await getContractSourceCode(config, contractAddress, read);
  } catch {
    source = null;
  }
  const report = await deployerReport(config, contractAddress, creator, {
    txHash: creation?.txHash,
    sampleSize,
    method: "Ethereum explorer getcontractcreation + creator txlist heuristics",
  });
  return { ...report, verifiedSourceHint: summarizeSource(source) };
}

export async function ethFundingTree(
  config: AppConfig,
  rootInput: string,
  maxDepth = 2,
  maxNodes = 12,
) {
  const root = assertAddress(rootInput);
  const read = ethereumExplorerRead(config);
  const hops: Array<{
    address: string;
    fundedBy: string | null;
    valueWei: string | null;
    valueEth: string | null;
    txHash: string | null;
    timestamp: number | null;
    depth: number;
  }> = [];
  const visited = new Set<string>();
  const queue: Array<{ address: string; depth: number }> = [{ address: root, depth: 0 }];
  while (queue.length > 0 && hops.length < maxNodes) {
    const current = queue.shift()!;
    const key = current.address.toLowerCase();
    if (visited.has(key)) continue;
    visited.add(key);
    let first = {
      funder: null as string | null,
      valueWei: null as string | null,
      txHash: null as string | null,
      timestamp: null as number | null,
    };
    try {
      const txs = asTxArray(
        await getAccountTxList(config, current.address, 1, 15, "asc", read),
      );
      const inferred = inferFirstFunder(current.address, txs);
      first = {
        funder: inferred.funder,
        valueWei: inferred.valueWei,
        txHash: inferred.txHash,
        timestamp: inferred.timestamp,
      };
      if (!first.funder) {
        const internal = asTxArray(
          await getAccountInternalTxs(config, current.address, 1, 10, "asc", read),
        );
        const inferredInternal = inferFirstFunder(current.address, internal);
        if (inferredInternal.funder) {
          first = {
            funder: inferredInternal.funder,
            valueWei: inferredInternal.valueWei,
            txHash: inferredInternal.txHash,
            timestamp: inferredInternal.timestamp,
          };
        }
      }
    } catch {
      // keep null funder
    }
    hops.push({
      address: current.address,
      fundedBy: first.funder,
      valueWei: first.valueWei,
      valueEth: first.valueWei ? formatEther(BigInt(first.valueWei)) : null,
      txHash: first.txHash,
      timestamp: first.timestamp,
      depth: current.depth,
    });
    if (first.funder && current.depth < maxDepth && hops.length + queue.length < maxNodes) {
      const parent = first.funder.toLowerCase();
      const knownOriginal = ethereumPairByAddress(parent);
      if (!visited.has(parent) && !knownOriginal) {
        queue.push({ address: first.funder, depth: current.depth + 1 });
      }
    }
  }
  const tree = buildFundingNodes(root, hops);
  return {
    ...tree,
    maxDepth,
    maxNodes,
    nodeCount: hops.length,
    ...stamp(root),
  };
}

const SHARE_SCALE = 1_000_000n;

function parseRawUnits(value: string | null | undefined): bigint | null {
  if (value == null) return null;
  const text = String(value).trim();
  if (!/^\d+$/.test(text)) return null;
  return BigInt(text);
}

function formatShare(raw: bigint, supply: bigint): string {
  const scaled = (raw * SHARE_SCALE) / supply;
  const whole = scaled / SHARE_SCALE;
  const fraction = (scaled % SHARE_SCALE).toString().padStart(6, "0");
  return `${whole.toString()}.${fraction}`;
}

export interface EthereumSupplyHolder {
  address: string;
  balance_raw: string;
  share: string | null;
}

/**
 * Sample balances divided by the reported total supply.
 * A missing supply or an unparsable balance leaves share null. It is not zero.
 * The sample is not the full holder set.
 */
export function ethereumSupplyDistribution(
  rows: ReadonlyArray<{ address: string; balance_raw: string }>,
  totalSupply: string | null | undefined,
): {
  sample_count: number;
  total_supply: string | null;
  holders: EthereumSupplyHolder[];
  sample_share: string | null;
  top1_share: string | null;
  top10_share: string | null;
  note: string;
} {
  const note =
    "Shares are this public holder sample divided by the reported total supply, scaled to six decimal places. " +
    "The sample is not the full holder set. top1_share and top10_share are from this sample only. " +
    "A missing supply or an unparsable balance leaves share null.";
  const supply = parseRawUnits(totalSupply ?? null);
  const parsed = rows.map((row) => ({
    address: row.address,
    balance_raw: row.balance_raw,
    raw: parseRawUnits(row.balance_raw),
  }));
  parsed.sort((a, b) => {
    if (a.raw === null && b.raw === null) return a.address.localeCompare(b.address);
    if (a.raw === null) return 1;
    if (b.raw === null) return -1;
    if (a.raw === b.raw) return a.address.localeCompare(b.address);
    return a.raw > b.raw ? -1 : 1;
  });
  if (supply === null || supply === 0n) {
    return {
      sample_count: rows.length,
      total_supply: supply === null ? null : supply.toString(),
      holders: parsed.map((row) => ({
        address: row.address,
        balance_raw: row.balance_raw,
        share: null,
      })),
      sample_share: null,
      top1_share: null,
      top10_share: null,
      note,
    };
  }
  let complete = true;
  let sampleRaw = 0n;
  const holders = parsed.map((row) => {
    if (row.raw === null) {
      complete = false;
      return { address: row.address, balance_raw: row.balance_raw, share: null };
    }
    sampleRaw += row.raw;
    return {
      address: row.address,
      balance_raw: row.balance_raw,
      share: formatShare(row.raw, supply),
    };
  });
  const top1 = parsed[0];
  const top1_share =
    top1 && top1.raw !== null ? formatShare(top1.raw, supply) : null;
  const topSlice = parsed.slice(0, 10);
  let top10_share: string | null = null;
  if (topSlice.length > 0 && topSlice.every((row) => row.raw !== null)) {
    const top10Raw = topSlice.reduce((sum, row) => sum + (row.raw as bigint), 0n);
    top10_share = formatShare(top10Raw, supply);
  }
  return {
    sample_count: rows.length,
    total_supply: supply.toString(),
    holders,
    sample_share: complete ? formatShare(sampleRaw, supply) : null,
    top1_share,
    top10_share,
    note,
  };
}

function holderRaw(row: { value?: string; balance?: string; address?: string | { hash?: string } }): {
  address: string;
  balance_raw: string;
} | null {
  const address =
    typeof row.address === "string"
      ? row.address
      : typeof row.address?.hash === "string"
        ? row.address.hash
        : null;
  const balance = row.value ?? row.balance;
  if (!address || balance == null || balance === "") return null;
  return { address, balance_raw: String(balance) };
}

export async function ethHolderRank(
  config: AppConfig,
  tokenInput: string,
  holderInput: string,
  page = 1,
  offset = 50,
) {
  const token = assertAddress(tokenInput);
  const address = assertAddress(holderInput);
  const read = ethereumExplorerRead(config);
  let holders: HolderLike[] = [];
  let source: "v2" | "module" = "v2";
  let totalSupply: string | null = null;
  let tokenInfo: unknown = null;
  if (page === 1) {
    try {
      const v2 = await getTokenHolders(config, token, { limit: offset, ...read });
      holders = (v2.items ?? []).map((item: TokenHolderItem) => ({
        address: item.address?.hash,
        value: item.value,
      }));
      const tip = v2.items?.[0]?.token;
      if (tip?.total_supply) totalSupply = tip.total_supply;
    } catch {
      source = "module";
    }
  } else {
    source = "module";
  }
  if (source === "module") {
    const [holdersRaw, supplyRaw, info] = await Promise.all([
      getTokenHoldersModule(config, token, page, offset, read),
      getTokenSupply(config, token, read).catch(() => null),
      getTokenInfo(config, token, read).catch(() => null),
    ]);
    holders = asHolderArray(holdersRaw);
    if (typeof supplyRaw === "string" || typeof supplyRaw === "number") {
      totalSupply = String(supplyRaw);
    }
    tokenInfo = info;
  }
  if (!totalSupply) {
    try {
      const v2info = await getTokenInfoV2(config, token, read);
      totalSupply = v2info.total_supply ?? null;
      tokenInfo = v2info;
    } catch {
      /* optional */
    }
  }
  const rank = computeHolderRank(holders, address, {
    page: source === "v2" ? 1 : page,
    offset,
    totalSupply,
    source,
  });
  const distributionRows = holders.flatMap((row) => {
    const parsed = holderRaw(row);
    return parsed ? [parsed] : [];
  });
  return {
    token,
    address,
    page,
    offset,
    holdersOnPage: holders.length,
    totalSupply,
    tokenInfo,
    source,
    supply_distribution: ethereumSupplyDistribution(distributionRows, totalSupply),
    ...rank,
    ...stamp(token),
  };
}

export async function ethWalletBalances(
  config: AppConfig,
  input: {
    address: string;
    extraTokens?: string[];
    includeCoreTokens?: boolean;
    maxTokens?: number;
  },
) {
  const address = assertAddress(input.address);
  const includeCore = input.includeCoreTokens !== false;
  const maxTokens = input.maxTokens ?? 40;
  const extra = input.extraTokens ?? [];
  const read = ethereumExplorerRead(config);
  const tokenSet = new Map<string, string>();
  for (const token of extra) {
    const resolved = assertAddress(token);
    tokenSet.set(resolved.toLowerCase(), resolved);
  }
  if (includeCore) {
    for (const token of ethereumPortfolioDefaults()) {
      if (!tokenSet.has(token.address.toLowerCase())) {
        tokenSet.set(token.address.toLowerCase(), token.address);
      }
    }
  }
  let discoveryMethod = includeCore ? "ethereum_originals" : "extra_only";
  try {
    const list = await getAccountTokenList(config, address, read);
    if (Array.isArray(list) && list.length > 0) {
      discoveryMethod = includeCore
        ? "explorer_tokenlist+ethereum_originals"
        : "explorer_tokenlist";
      for (const item of list) {
        const row = item as {
          contractAddress?: string;
          tokenAddress?: string;
          address?: string;
        };
        const contract = row.contractAddress ?? row.tokenAddress ?? row.address;
        if (contract && /^0x[a-fA-F0-9]{40}$/.test(contract)) {
          const resolved = assertAddress(contract);
          if (!tokenSet.has(resolved.toLowerCase())) {
            tokenSet.set(resolved.toLowerCase(), resolved);
          }
        }
      }
    } else {
      const transfers = await getAccountTokenTransfers(config, address, {
        page: 1,
        offset: 50,
        ...read,
      });
      if (Array.isArray(transfers) && transfers.length > 0) {
        discoveryMethod = includeCore
          ? "explorer_tokentx+ethereum_originals"
          : "explorer_tokentx";
        for (const transfer of transfers) {
          const contract = (transfer as { contractAddress?: string }).contractAddress;
          if (contract && /^0x[a-fA-F0-9]{40}$/.test(contract)) {
            const resolved = assertAddress(contract);
            if (!tokenSet.has(resolved.toLowerCase())) {
              tokenSet.set(resolved.toLowerCase(), resolved);
            }
          }
        }
      }
    }
  } catch {
    discoveryMethod = includeCore
      ? "ethereum_originals_explorer_failed"
      : "explorer_failed";
  }
  const tokens = [...tokenSet.values()].slice(0, maxTokens);
  const portfolio =
    tokens.length > 0
      ? await ethGetPortfolio(config, address, tokens, true)
      : null;
  const native = portfolio
    ? portfolio.native
    : await ethNativeOnly(config, address);
  const rows = portfolio?.tokens ?? [];
  return {
    address,
    chain: "ethereum" as const,
    chainId: ETHEREUM_CHAIN_ID,
    researchOnly: true,
    signing: false,
    native,
    tokens: rows,
    nonZeroCount: countNonZeroSuccessfulBalances(rows),
    tokenCount: rows.length,
    discovery: {
      method: discoveryMethod,
      maxTokens,
      includeCoreTokens: includeCore,
      core: "ethereum_originals",
    },
    identity_note: IDENTITY,
    note: `${ETHEREUM_RESEARCH_NOTE} Core defaults are the Ethereum originals, not the PulseChain e* list.`,
    explorer: ethereumReadTargets(config).explorerApi,
  };
}

async function ethNativeOnly(config: AppConfig, address: string) {
  const balance = await ethGetBalance(config, address);
  return {
    kind: "native" as const,
    symbol: ETHEREUM_NATIVE_SYMBOL,
    decimals: ETHEREUM_NATIVE_DECIMALS,
    balanceWei: balance.balanceWei,
    balanceFormatted: balance.balanceEth,
    address,
  };
}

const PULSECHAIN_ONLY_LEAGUE_SYMBOLS = new Set(["PLS", "WPLS", "PLSX", "INC"]);

export async function ethHolderLeagues(
  config: AppConfig,
  input: { symbol?: string; address?: string },
) {
  const symbol = input.symbol?.trim().toUpperCase();
  let tokenAddress: Address;
  let resolvedSymbol: string | null;
  if (symbol && PULSECHAIN_ONLY_LEAGUE_SYMBOLS.has(symbol)) {
    throw new AppError(
      `${symbol} is a PulseChain token. Omit chain, or pass DAI, HEX, USDC, USDT, or an Ethereum token address such as WETH or WBTC.`,
      "VALIDATION_ERROR",
    );
  }
  if (symbol) {
    const resolved = resolveEthereumToken(symbol);
    tokenAddress = resolved.address;
    resolvedSymbol = resolved.symbol ?? symbol;
  } else if (input.address) {
    const resolved = resolveEthereumToken(input.address);
    tokenAddress = resolved.address;
    resolvedSymbol = resolved.symbol ?? null;
  } else {
    throw new AppError(
      "Provide DAI, HEX, USDC, or USDT, or an Ethereum token address.",
      "VALIDATION_ERROR",
    );
  }

  const read = ethereumExplorerRead(config);
  const [holdersRes, v2Meta, dex] = await Promise.all([
    getTokenHolders(config, tokenAddress, { limit: 50, ...read }),
    getTokenInfoV2(config, tokenAddress, read).catch(() => null),
    getDexScreenerTokens(config, [tokenAddress], { chainId: "ethereum" }),
  ]);
  const priceUsd = dex.ok ? bestEthereumPriceUsd(dex.data.pairs) : null;
  const decimals = Number(v2Meta?.decimals ?? 18);
  const items = holdersRes.items ?? [];
  const holders = items.map((h) => {
    const raw = Number(h.value);
    const balance =
      Number.isFinite(raw) && decimals >= 0 && decimals < 36 ? raw / 10 ** decimals : raw;
    const balanceUsd =
      priceUsd !== null && Number.isFinite(balance) ? balance * priceUsd : null;
    const holderName = h.address.name;
    return {
      address: h.address.hash,
      is_contract: Boolean(h.address.is_contract),
      name:
        typeof holderName === "string" && holderName.trim() !== "" ? holderName : null,
      is_verified:
        typeof h.address.is_verified === "boolean" ? h.address.is_verified : null,
      balance_raw: h.value,
      balance,
      balance_usd: balanceUsd,
      tier: balanceUsd === null ? null : tierForUsd(balanceUsd),
    };
  });
  const priced = holders.filter(
    (h): h is typeof h & { balance_usd: number } => h.balance_usd !== null,
  );
  return {
    ...ethereumSameAddressFields(tokenAddress),
    symbol: resolvedSymbol ?? v2Meta?.symbol ?? null,
    address: tokenAddress.toLowerCase(),
    price_usd: priceUsd,
    price_source: priceUsd === null ? null : "dexscreener",
    total_holders_reported: v2Meta?.holders ? Number(v2Meta.holders) : null,
    sample_size: holders.length,
    tiers:
      priceUsd === null
        ? []
        : bucketHoldersByLeague(priced.map((h) => ({ balanceUsd: h.balance_usd }))),
    top_holders: holders.slice(0, 20),
    supply_distribution: ethereumSupplyDistribution(
      holders.map((holder) => ({
        address: holder.address,
        balance_raw: holder.balance_raw,
      })),
      v2Meta?.total_supply ?? null,
    ),
    tier_thresholds_usd: {
      poseidon: 1_000_000,
      whale: 100_000,
      shark: 10_000,
      dolphin: 1_000,
      squid: 100,
      turtle: 0,
    },
    limitations: [
      "Based on the public Ethereum explorer top-holders sample (not the full holder set).",
      priceUsd === null
        ? "No public DexScreener USD price was found, so league tiers are omitted rather than invented."
        : "USD values use the deepest public DexScreener Ethereum pair. They can diverge from other venues.",
      "PulseChain symbols PLS, WPLS, PLSX, and INC are not Ethereum assets.",
      ETHEREUM_RESEARCH_NOTE,
    ],
    method:
      priceUsd === null
        ? "Ethereum explorer holders; no USD price"
        : "Ethereum explorer holders + public DexScreener price",
    confidence: holders.length > 0 && priceUsd !== null && priceUsd > 0 ? "medium" : "low",
    source: "public Ethereum explorer + DexScreener",
    identity_note: IDENTITY,
  };
}

type EthereumDexPair = {
  dexId?: string;
  url?: string;
  pairAddress?: string;
  labels?: string[];
  baseToken?: { address: string; name?: string; symbol?: string };
  quoteToken?: { address: string; name?: string; symbol?: string };
  priceNative?: string;
  priceUsd?: string | null;
  priceChange?: Record<string, number> | null;
  volume?: Record<string, number>;
  liquidity?: { usd?: number | null; base?: number; quote?: number } | null;
  fdv?: number | null;
  marketCap?: number | null;
  pairCreatedAt?: number | null;
  txns?: Record<string, { buys?: number; sells?: number }>;
  boostsActive?: number;
};

function finiteNonNegative(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

/** Sum published USD liquidity and age from the oldest pair. Missing figures stay null. */
function ethereumPoolSignals(pairs: EthereumDexPair[], nowMs: number) {
  let liquidityUsd: number | null = null;
  let oldest: number | null = null;
  for (const pair of pairs) {
    const usd = finiteNonNegative(pair.liquidity?.usd);
    if (usd !== null) liquidityUsd = (liquidityUsd ?? 0) + usd;
    const created = pair.pairCreatedAt;
    if (typeof created === "number" && Number.isFinite(created) && created > 0) {
      const createdMs = created > 1e12 ? created : created * 1000;
      oldest = oldest === null ? createdMs : Math.min(oldest, createdMs);
    }
  }
  return {
    liquidityUsd,
    ageDays: oldest === null ? null : Math.max(0, (nowMs - oldest) / 86_400_000),
    pairCount: pairs.length,
  };
}

function finiteCount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Public DexScreener buy/sell counts. A missing side stays null and is not scored as zero. */
function txnWindow(
  pair: EthereumDexPair | undefined,
  key: "m5" | "h24",
): { buys: number | null; sells: number | null } | null {
  const window = pair?.txns?.[key];
  if (!window) return null;
  const buys = finiteCount(window.buys);
  const sells = finiteCount(window.sells);
  if (buys === null && sells === null) return null;
  return { buys, sells };
}

function finitePriceChange(
  pair: EthereumDexPair | undefined,
  key: "m5" | "h1" | "h6",
): number | null {
  const value = pair?.priceChange?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function finiteVolume(
  pair: EthereumDexPair | undefined,
  key: "m5",
): number | null {
  const value = pair?.volume?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function pairLabels(pair: EthereumDexPair | undefined): string[] | null {
  if (!Array.isArray(pair?.labels)) return null;
  const labels = pair.labels.filter(
    (label) => typeof label === "string" && label.trim() !== "",
  );
  return labels.length > 0 ? labels : null;
}

function boostsActive(pair: EthereumDexPair | undefined): number | null {
  const value = pair?.boostsActive;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function liquiditySide(
  pair: EthereumDexPair | undefined,
  side: "base" | "quote",
): number | null {
  const value = pair?.liquidity?.[side];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

async function ethereumDexPairs(config: AppConfig, address: Address) {
  const dex = await getDexScreenerTokens(config, [address], { chainId: "ethereum" });
  if (!dex.ok) return { pairs: [] as EthereumDexPair[], error: dex.reason };
  return { pairs: dex.data.pairs as EthereumDexPair[], error: null as string | null };
}

function sameAddress(left: string | undefined, right: string): boolean {
  return left?.toLowerCase() === right.toLowerCase();
}

export async function ethTokenPrice(config: AppConfig, address: Address) {
  const { pairs, error } = await ethereumDexPairs(config, address);
  let bestLiquidity = -1;
  let best: EthereumDexPair | undefined;
  for (const pair of pairs) {
    if (!sameAddress(pair.baseToken?.address, address)) continue;
    const px = Number(pair.priceUsd);
    if (!Number.isFinite(px) || px <= 0) continue;
    const liquidity = pair.liquidity?.usd ?? 0;
    if (liquidity >= bestLiquidity) {
      bestLiquidity = liquidity;
      best = pair;
    }
  }
  const priceUsd = best ? Number(best.priceUsd) : null;
  return {
    ...ethereumSameAddressFields(address),
    address: address.toLowerCase(),
    symbol: best?.baseToken?.symbol ?? null,
    name: best?.baseToken?.name ?? null,
    price_usd: priceUsd,
    price_pls: null,
    price_change_m5:
      typeof best?.priceChange?.m5 === "number" && Number.isFinite(best.priceChange.m5)
        ? best.priceChange.m5
        : null,
    price_change_h1:
      typeof best?.priceChange?.h1 === "number" && Number.isFinite(best.priceChange.h1)
        ? best.priceChange.h1
        : null,
    price_change_h6:
      typeof best?.priceChange?.h6 === "number" && Number.isFinite(best.priceChange.h6)
        ? best.priceChange.h6
        : null,
    price_change_24h: best?.priceChange?.h24 ?? null,
    volume_24h: best?.volume?.h24 ?? null,
    volume_usd_m5: finiteVolume(best, "m5"),
    volume_window: best ? "trailing_24h" : null,
    price_change_window: best ? "trailing_24h" : null,
    liquidity_usd: best ? (best.liquidity?.usd ?? null) : null,
    liquidity_base: liquiditySide(best, "base"),
    liquidity_quote: liquiditySide(best, "quote"),
    labels: pairLabels(best),
    boosts_active: boostsActive(best),
    market_cap: best?.marketCap ?? null,
    fdv: typeof best?.fdv === "number" && Number.isFinite(best.fdv) ? best.fdv : null,
    price_native:
      typeof best?.priceNative === "string" && best.priceNative.trim() !== ""
        ? best.priceNative
        : null,
    quote_token: best?.quoteToken?.address
      ? {
          address: best.quoteToken.address,
          symbol: best.quoteToken.symbol ?? null,
        }
      : null,
    txns_m5: txnWindow(best, "m5"),
    txns_h24: txnWindow(best, "h24"),
    pair_address: best?.pairAddress ?? null,
    dex: best?.dexId ?? null,
    pair_count: pairs.length,
    method: "public DexScreener Ethereum pair (base token)",
    confidence: priceUsd !== null && priceUsd > 0 ? "medium" : "low",
    source: "dexscreener",
    source_error: error,
    identity_note: IDENTITY,
    note:
      priceUsd === null
        ? "No public DexScreener Ethereum pair lists this address as the base token, so no USD price was invented. Omit chain for the PulseChain subgraph price."
        : "USD price is the deepest public DexScreener Ethereum pair. fdv, price_native, quote_token, volume_usd_m5, txns_m5, labels, base and quote liquidity, and boosts_active are that pair's published figures. boosts_active is not a lookup of the latest boosts page. A missing figure stays null. It is not PulseX derivedUSD and there is no PLS price. Omit chain for the PulseChain call.",
  };
}

export async function ethTokenLiquidity(
  config: AppConfig,
  address: Address,
  limit: number,
) {
  const { pairs, error } = await ethereumDexPairs(config, address);
  const ranked = [...pairs].sort((left, right) => {
    const leftUsd = finiteNonNegative(left.liquidity?.usd) ?? -1;
    const rightUsd = finiteNonNegative(right.liquidity?.usd) ?? -1;
    if (rightUsd !== leftUsd) return rightUsd - leftUsd;
    return (left.pairAddress ?? "").localeCompare(right.pairAddress ?? "");
  });
  const rows = ranked.slice(0, limit).map((pair) => {
    const created = pair.pairCreatedAt;
    const createdMs =
      typeof created === "number" && Number.isFinite(created) && created > 0
        ? created > 1e12
          ? created
          : created * 1000
        : null;
    const ageDays =
      createdMs === null ? null : Math.max(0, (Date.now() - createdMs) / 86_400_000);
    const change = pair.priceChange?.h24;
    const basePrice = Number(pair.priceUsd);
    const priceUsd =
      sameAddress(pair.baseToken?.address, address) &&
      Number.isFinite(basePrice) &&
      basePrice > 0
        ? basePrice
        : null;
    return {
      pair_address: pair.pairAddress ?? null,
      dex: pair.dexId ?? null,
      url: pair.url ?? null,
      token0_address: pair.baseToken?.address ?? null,
      token0_symbol: pair.baseToken?.symbol ?? null,
      token1_address: pair.quoteToken?.address ?? null,
      token1_symbol: pair.quoteToken?.symbol ?? null,
      liquidity_usd: pair.liquidity?.usd ?? null,
      liquidity_base: liquiditySide(pair, "base"),
      liquidity_quote: liquiditySide(pair, "quote"),
      labels: pairLabels(pair),
      boosts_active: boostsActive(pair),
      volume_usd_h24: pair.volume?.h24 ?? null,
      volume_usd_m5: finiteVolume(pair, "m5"),
      price_usd: priceUsd,
      price_change_m5: finitePriceChange(pair, "m5"),
      price_change_h1: finitePriceChange(pair, "h1"),
      price_change_h6: finitePriceChange(pair, "h6"),
      price_change_h24: typeof change === "number" && Number.isFinite(change) ? change : null,
      pair_created_at: createdMs,
      age_days: ageDays,
      txns_m5: txnWindow(pair, "m5"),
      txns_h24: txnWindow(pair, "h24"),
    };
  });
  const known = rows.filter(
    (row): row is typeof row & { liquidity_usd: number } =>
      typeof row.liquidity_usd === "number",
  );
  const total = known.reduce((sum, row) => sum + row.liquidity_usd, 0);
  return {
    ...ethereumSameAddressFields(address),
    address: address.toLowerCase(),
    total_liquidity_usd: rows.length > 0 && known.length > 0 ? total : null,
    pair_count: rows.length,
    pairs: rows,
    source: "dexscreener",
    source_error: error,
    method: "public DexScreener Ethereum pairs",
    identity_note: IDENTITY,
    note:
      rows.length === 0
        ? "No public DexScreener Ethereum pairs were found. Liquidity was not scored as zero. Omit chain for PulseX reserves."
        : "USD liquidity is the public DexScreener pair quote, not PulseX reserveUSD. Pairs are ordered by published USD liquidity. price_usd is set only when this token is the base token. m5 windows, shorter price changes, labels, base and quote liquidity, and boosts_active stay null when unpublished. boosts_active is not a lookup of the latest boosts page. A missing figure stays null. Omit chain for the PulseChain call.",
  };
}

function bestEthereumPriceUsd(
  pairs: Array<{ priceUsd?: string | null; liquidity?: { usd?: number | null } | null }>,
): number | null {
  let bestLiquidity = -1;
  let price: number | null = null;
  for (const pair of pairs) {
    const px = Number(pair.priceUsd);
    const liquidity = pair.liquidity?.usd ?? 0;
    if (!Number.isFinite(px) || px <= 0) continue;
    if (liquidity >= bestLiquidity) {
      bestLiquidity = liquidity;
      price = px;
    }
  }
  return price;
}

export async function ethTokenSafety(config: AppConfig, address: Address) {
  const read = ethereumExplorerRead(config);
  const [sourceCode, abiRaw, holdersRes, v2Meta, dex] = await Promise.all([
    getContractSourceCode(config, address, read).catch(() => []),
    getContractAbi(config, address, read).catch(() => ""),
    getTokenHolders(config, address, { limit: 50, ...read }).catch(() => ({
      items: [] as Awaited<ReturnType<typeof getTokenHolders>>["items"],
    })),
    getTokenInfoV2(config, address, read).catch(() => null),
    ethereumDexPairs(config, address),
  ]);
  const pools = dex.error ? null : ethereumPoolSignals(dex.pairs, Date.now());
  const sourceEntry = sourceCode[0];
  const sourceText = sourceEntry?.SourceCode ?? "";
  const abiText = typeof abiRaw === "string" ? abiRaw : (sourceEntry?.ABI ?? "");
  const verified =
    Boolean(sourceText && sourceText !== "0" && sourceText.length > 2) ||
    (Boolean(abiText) &&
      abiText !== "Contract source code not verified" &&
      !abiText.includes("not verified"));
  const suspiciousAbi = scanSuspiciousPatterns(`${sourceText}\n${abiText}`);
  const supply = Number(holdersRes.items[0]?.token?.total_supply ?? v2Meta?.total_supply ?? 0);
  let topHolderShare: number | null = null;
  let top10Share: number | null = null;
  const items = holdersRes.items ?? [];
  if (supply > 0 && items.length > 0) {
    const balances = items.map((h) => Number(h.value));
    topHolderShare = balances[0]! / supply;
    top10Share = balances.slice(0, 10).reduce((a, b) => a + b, 0) / supply;
  }
  const honeypotFlags: string[] = [];
  if (topHolderShare !== null && topHolderShare > 0.8) {
    honeypotFlags.push("extreme_holder_concentration");
  }
  const ownerInfo = await readEthereumOwner(config, address);
  const sellSimulation = await simulateEthereumTransfer(
    config,
    address,
    items[0]?.address?.hash,
    supply > 0,
  );
  if (sellSimulation.success === false) {
    honeypotFlags.push(
      sellSimulation.detail.includes("ABI false")
        ? "transfer_simulation_false"
        : "transfer_simulation_revert",
    );
  }
  const { score, grade, factors } = computeSafetyScore({
    verified,
    ownershipRenounced: ownerInfo.renounced,
    liquidityUsd: pools?.liquidityUsd ?? null,
    topHolderShare,
    top10Share,
    ageDays: pools?.ageDays ?? null,
    honeypotFlags,
    suspiciousAbi,
  });
  return {
    ...ethereumSameAddressFields(address),
    address: address.toLowerCase(),
    symbol: v2Meta?.symbol ?? null,
    name: v2Meta?.name ?? sourceEntry?.ContractName ?? null,
    score,
    grade,
    is_honeypot_heuristic: honeypotFlags.length >= 2 || sellSimulation.success === false,
    ownership_renounced: ownerInfo.renounced,
    owner: ownerInfo.owner,
    verified,
    buy_tax: null,
    sell_tax: null,
    tax_note:
      "Buy/sell tax percentages require a fee-simulation contract. They are not available from public Ethereum reads alone.",
    liquidity_usd: pools?.liquidityUsd ?? null,
    pair_count: pools?.pairCount ?? null,
    top_holder_share: topHolderShare,
    top10_holder_share: top10Share,
    age_days: pools?.ageDays ?? null,
    suspicious_abi: suspiciousAbi,
    honeypot_flags: honeypotFlags,
    sell_simulation: sellSimulation,
    factors,
    limitations: [
      "Heuristic score only. This is not a security audit.",
      "PulseX reserves are not read on Ethereum. Public DexScreener USD liquidity and pair age are used when published. A missing figure is omitted rather than scored as zero.",
      "Cannot detect every honeypot, hidden mint, or malicious proxy.",
      "Holder data is the public explorer top-holders page.",
      ETHEREUM_RESEARCH_NOTE,
    ],
    method: "ethereum explorer + public RPC heuristic",
    identity_note: IDENTITY,
  };
}

async function readEthereumOwner(config: AppConfig, address: Address) {
  let client: PublicClient;
  try {
    client = await getVerifiedEthereumClient(config);
  } catch {
    return { owner: null as string | null, renounced: null as boolean | null };
  }
  for (const abi of [OWNER_ABI, GET_OWNER_ABI]) {
    try {
      const owner = await client.readContract({
        address,
        abi,
        functionName: abi === OWNER_ABI ? "owner" : "getOwner",
      });
      const normalized = getAddress(String(owner));
      return {
        owner: normalized,
        renounced: isAddressEqual(normalized, getAddress(ZERO_ADDRESS)),
      };
    } catch {
      continue;
    }
  }
  return { owner: null, renounced: null };
}

async function simulateEthereumTransfer(
  config: AppConfig,
  token: Address,
  holder: string | undefined,
  hasSupply: boolean,
) {
  if (!holder || !hasSupply) {
    return { attempted: false, success: null as boolean | null, detail: "skipped" };
  }
  let client: PublicClient;
  try {
    client = await getVerifiedEthereumClient(config);
  } catch {
    return {
      attempted: false,
      success: null,
      detail: "skipped because the Ethereum RPC did not answer",
    };
  }
  try {
    const data = encodeTransferCalldata(
      "0x000000000000000000000000000000000000dEaD",
      1n,
    );
    const ret = await client.call({
      account: getAddress(holder),
      to: token,
      data,
    });
    const dataHex = (typeof ret === "string" ? ret : ret?.data) as Hex | undefined;
    const succeeded = erc20CallIndicatesSuccess(dataHex);
    return {
      attempted: true,
      success: succeeded,
      detail: succeeded
        ? "staticcall transfer(1) from top holder to dead did not revert"
        : "staticcall transfer(1) returned ABI false (token rejected the transfer without reverting)",
    };
  } catch (err) {
    return {
      attempted: true,
      success: false,
      detail: `transfer simulation reverted: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

function encodeTransferCalldata(to: string, amount: bigint): Hex {
  const selector = "a9059cbb";
  const toClean = to.toLowerCase().replace(/^0x/, "").padStart(64, "0");
  const amt = amount.toString(16).padStart(64, "0");
  return `0x${selector}${toClean}${amt}`;
}

function erc20CallIndicatesSuccess(data: Hex | undefined): boolean {
  if (data === undefined || data === "0x") return true;
  const stripped = data.replace(/^0x/i, "");
  if (stripped.length === 64) return !/^0+$/.test(stripped);
  return stripped.length > 0 && !/^0+$/.test(stripped);
}
