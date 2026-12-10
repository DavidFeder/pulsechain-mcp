/**
 * Ethereum mainnet research for explorer-backed analytics.
 * PulseChain handlers do not call this module. Nothing here signs.
 */

import { formatEther } from "viem";
import { ethereumReadTargets } from "../../config.js";
import { ETHEREUM_CHAIN_ID, ETHEREUM_NATIVE_DECIMALS, ETHEREUM_NATIVE_SYMBOL } from "../../constants.js";
import {
  getAccountInternalTxs,
  getAccountTokenList,
  getAccountTokenTransfers,
  getAccountTxList,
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
} from "../../data/researchChain.js";
import type { AppConfig } from "../../types.js";
import { assertAddress } from "../../utils/safety.js";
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
  return {
    token,
    address,
    page,
    offset,
    holdersOnPage: holders.length,
    totalSupply,
    tokenInfo,
    source,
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
