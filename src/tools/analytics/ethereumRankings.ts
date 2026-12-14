/**
 * Ethereum WETH-pool rankings from public DexScreener.
 * PulseChain get_top_* / get_honeypots handlers do not call this module.
 * Nothing here signs, and nothing here reads the PulseX subgraph.
 */

import {
  ETHEREUM_CHAIN_ID,
  FORK_DAI_ADDRESS,
  FORK_USDT_ADDRESS,
  FORK_WETH_ADDRESS,
  HEX_ADDRESS,
  PWBTC_ADDRESS,
} from "../../constants.js";
import {
  getDexScreenerTokenPairs,
  type DexScreenerFetchOptions,
  type DexScreenerPairSummary,
} from "../../data/dexscreener.js";
import { ETHEREUM_USDC_ADDRESS } from "../../data/researchChain.js";
import type { AppConfig } from "../../types.js";
import { AppError } from "../../utils/errors.js";
import { HEURISTIC_SCORE_HONESTY } from "./helpers.js";

/** Ethereum WETH. On PulseChain this same address is the state-fork copy, not bridged WETH. */
export const ETHEREUM_WETH_ANCHOR = FORK_WETH_ADDRESS;

const WETH_FORK_NOTE =
  "On PulseChain the same address is the state-fork copy, not bridged WETH.";

const WINDOW_NOTE =
  "When DexScreener publishes them, rows include h1 and h6 volume, the h24 price change, pair age, and market_cap or fdv. A missing figure is omitted.";

const PAIR_DEPTH_NOTE =
  "Pair rows also include the m5 volume and transaction window, the m5, h1, and h6 price changes, labels, base and quote liquidity, and boosts_active when those figures are published. boosts_active is the pair's published active boost count, not a lookup of the latest boosts page. A missing figure is omitted.";

const TOKEN_CHANGE_NOTE =
  "best_pair_price_change_h24 is the h24 change on the pair with the largest selected metric, not a weighted average.";

const PAIRS_NOTE =
  "DexScreener pools that include Ethereum WETH, not every Ethereum pair and not PulseX. " +
  WETH_FORK_NOTE +
  " " +
  WINDOW_NOTE +
  " " +
  PAIR_DEPTH_NOTE;

const TOKENS_NOTE =
  "Tokens that have a DexScreener pool with Ethereum WETH. Not a full-market ranking and not PulseX. " +
  WETH_FORK_NOTE +
  " " +
  WINDOW_NOTE +
  " " +
  TOKEN_CHANGE_NOTE;

const HONEYPOT_NOTE =
  "Heuristic DexScreener screen of pools that include Ethereum WETH. Not an ABI scan and not PulseX. " +
  WETH_FORK_NOTE;

const HONEYPOT_DISCLAIMER =
  "This is not a confirmed honeypot. Heuristic only — verify before trading.";

const HONEYPOT_METHOD = "DexScreener WETH-pool screen";

const MAJOR_HONEYPOT_METHOD = "DexScreener major-quote pool screen";

/** Quote assets for quotes=major. On PulseChain these addresses are state-fork copies. */
export const ETHEREUM_MAJOR_QUOTE_ANCHORS = [
  { symbol: "WETH", address: FORK_WETH_ADDRESS },
  { symbol: "USDC", address: ETHEREUM_USDC_ADDRESS },
  { symbol: "USDT", address: FORK_USDT_ADDRESS },
  { symbol: "DAI", address: FORK_DAI_ADDRESS },
] as const;

/** Ethereum stETH (Lido). On PulseChain this same address is the state-fork copy. */
export const ETHEREUM_STETH_ADDRESS =
  "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84";

/**
 * quotes=extended keeps the major set and adds Ethereum WBTC and stETH.
 * On PulseChain those addresses are state-fork copies, not bridged e* tokens.
 */
export const ETHEREUM_EXTENDED_QUOTE_ANCHORS = [
  ...ETHEREUM_MAJOR_QUOTE_ANCHORS,
  { symbol: "WBTC", address: PWBTC_ADDRESS },
  { symbol: "stETH", address: ETHEREUM_STETH_ADDRESS },
] as const;

export type EthereumQuoteUniverse = "weth" | "major" | "extended";

const WETH_ANCHORS = new Map<string, string>([
  [ETHEREUM_WETH_ANCHOR.toLowerCase(), "WETH"],
]);

const MAJOR_ANCHORS = new Map<string, string>(
  ETHEREUM_MAJOR_QUOTE_ANCHORS.map((row) => [row.address.toLowerCase(), row.symbol]),
);

const EXTENDED_ANCHORS = new Map<string, string>(
  ETHEREUM_EXTENDED_QUOTE_ANCHORS.map((row) => [row.address.toLowerCase(), row.symbol]),
);

const MAJOR_PAIRS_NOTE =
  "DexScreener pools that include Ethereum WETH, USDC, USDT, or DAI, not every Ethereum pair and not PulseX. " +
  "On PulseChain those same addresses are state-fork copies, not bridged e* tokens. " +
  WINDOW_NOTE +
  " " +
  PAIR_DEPTH_NOTE;

const MAJOR_TOKENS_NOTE =
  "Tokens on the other side of a DexScreener pool with Ethereum WETH, USDC, USDT, or DAI. " +
  "Not a full-market ranking and not PulseX. " +
  "On PulseChain those anchor addresses are state-fork copies, not bridged e* tokens. " +
  WINDOW_NOTE +
  " " +
  TOKEN_CHANGE_NOTE;

const MAJOR_HONEYPOT_NOTE =
  "Heuristic DexScreener screen of pools that include Ethereum WETH, USDC, USDT, or DAI. " +
  "Not an ABI scan and not PulseX. " +
  "On PulseChain those same addresses are state-fork copies, not bridged e* tokens.";

const MAJOR_SCAM_METHOD =
  "DexScreener major-quote screen: young pairs with high volume/liquidity, and thin liquidity with high buy/sell activity. LP-burn alerts are omitted.";

const MAJOR_SCAM_NOTE =
  "Heuristic DexScreener screen of pools that include Ethereum WETH, USDC, USDT, or DAI. " +
  "Not an ABI scan, not PulseX, and not a confirmed scam. " +
  "LP-burn alerts are omitted on this path and are not treated as clean. minBurnUsd is accepted and ignored. " +
  "On PulseChain those same addresses are state-fork copies, not bridged e* tokens.";

const EXTENDED_PAIRS_NOTE =
  "DexScreener pools that include Ethereum WETH, USDC, USDT, DAI, WBTC, or stETH, not every Ethereum pair and not PulseX. " +
  "On PulseChain those same addresses are state-fork copies, not bridged e* tokens. " +
  WINDOW_NOTE +
  " " +
  PAIR_DEPTH_NOTE;

const EXTENDED_TOKENS_NOTE =
  "Tokens on the other side of a DexScreener pool with Ethereum WETH, USDC, USDT, DAI, WBTC, or stETH. " +
  "Not a full-market ranking and not PulseX. " +
  "On PulseChain those anchor addresses are state-fork copies, not bridged e* tokens. " +
  WINDOW_NOTE +
  " " +
  TOKEN_CHANGE_NOTE;

const EXTENDED_HONEYPOT_METHOD = "DexScreener extended-quote pool screen";

const EXTENDED_HONEYPOT_NOTE =
  "Heuristic DexScreener screen of pools that include Ethereum WETH, USDC, USDT, DAI, WBTC, or stETH. " +
  "Not an ABI scan and not PulseX. " +
  "On PulseChain those same addresses are state-fork copies, not bridged e* tokens.";

const EXTENDED_SCAM_METHOD =
  "DexScreener extended-quote screen: young pairs with high volume/liquidity, and thin liquidity with high buy/sell activity. LP-burn alerts are omitted.";

const EXTENDED_SCAM_NOTE =
  "Heuristic DexScreener screen of pools that include Ethereum WETH, USDC, USDT, DAI, WBTC, or stETH. " +
  "Not an ABI scan, not PulseX, and not a confirmed scam. " +
  "LP-burn alerts are omitted on this path and are not treated as clean. minBurnUsd is accepted and ignored. " +
  "On PulseChain those same addresses are state-fork copies, not bridged e* tokens. WBTC and stETH here are not bridged e* tokens.";

export function parseEthereumQuotes(value: unknown): EthereumQuoteUniverse {
  if (value === undefined || value === "weth") return "weth";
  if (value === "major") return "major";
  if (value === "extended") return "extended";
  throw new AppError(
    'quotes must be "weth", "major", or "extended".',
    "VALIDATION_ERROR",
  );
}

function anchorsFor(universe: EthereumQuoteUniverse): ReadonlyMap<string, string> {
  if (universe === "extended") return EXTENDED_ANCHORS;
  if (universe === "major") return MAJOR_ANCHORS;
  return WETH_ANCHORS;
}

function anchorAddresses(universe: EthereumQuoteUniverse): string[] {
  if (universe === "extended") {
    return ETHEREUM_EXTENDED_QUOTE_ANCHORS.map((row) => row.address);
  }
  if (universe === "major") {
    return ETHEREUM_MAJOR_QUOTE_ANCHORS.map((row) => row.address);
  }
  return [ETHEREUM_WETH_ANCHOR];
}

type RankSort = "volume" | "liquidity" | "tx_count";

type TokenSide = { address: string; symbol: string; name: string };

const CORE_ETHEREUM_SKIP = new Set(
  [
    FORK_WETH_ADDRESS,
    ETHEREUM_USDC_ADDRESS,
    HEX_ADDRESS,
    FORK_DAI_ADDRESS,
    FORK_USDT_ADDRESS,
    PWBTC_ADDRESS,
    ETHEREUM_STETH_ADDRESS,
  ].map((address) => address.toLowerCase()),
);

function finiteNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function asSort(value: unknown): RankSort {
  if (value === "liquidity" || value === "tx_count" || value === "volume") {
    return value;
  }
  return "volume";
}

function clampLimit(value: unknown, fallback: number, max: number): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(1, Math.trunc(parsed)));
}

function metricKey(sort: RankSort): "volume_usd_h24" | "liquidity_usd" | "tx_count_h24" {
  if (sort === "liquidity") return "liquidity_usd";
  if (sort === "tx_count") return "tx_count_h24";
  return "volume_usd_h24";
}

/** Selected ranking metric. Missing buys or sells are not treated as zero. */
export function ethereumPairMetric(
  pair: DexScreenerPairSummary,
  sort: RankSort,
): number | undefined {
  if (sort === "volume") return finiteNumber(pair.volume?.h24);
  if (sort === "liquidity") return finiteNumber(pair.liquidity?.usd);
  const window = pair.txns?.h24;
  if (!window) return undefined;
  const buys = finiteNumber(window.buys);
  const sells = finiteNumber(window.sells);
  if (buys === undefined || sells === undefined) return undefined;
  return buys + sells;
}

function sideView(side: DexScreenerPairSummary["baseToken"]): TokenSide {
  return {
    address: side.address.toLowerCase(),
    symbol: side.symbol,
    name: side.name,
  };
}

/**
 * Non-anchor side of a pool. Anchor-to-anchor pools have no ranked token.
 * The default anchor set is Ethereum WETH, which keeps the 1.2.9 lists.
 */
function counterpart(
  pair: DexScreenerPairSummary,
  anchors: ReadonlyMap<string, string> = WETH_ANCHORS,
): TokenSide | null {
  const base = pair.baseToken.address.toLowerCase();
  const quote = pair.quoteToken.address.toLowerCase();
  const baseIsAnchor = anchors.has(base);
  const quoteIsAnchor = anchors.has(quote);
  if (baseIsAnchor === quoteIsAnchor) return null;
  if (baseIsAnchor && quote !== "") return sideView(pair.quoteToken);
  if (quoteIsAnchor && base !== "") return sideView(pair.baseToken);
  return null;
}

function anchorHint(
  pair: DexScreenerPairSummary,
  anchors: ReadonlyMap<string, string>,
): string {
  return (
    anchors.get(pair.baseToken.address.toLowerCase()) ??
    anchors.get(pair.quoteToken.address.toLowerCase()) ??
    ""
  );
}

function priceUsd(pair: DexScreenerPairSummary): number | undefined {
  return finiteNumber(pair.priceUsd);
}

function publicSide(side: DexScreenerPairSummary["baseToken"]): {
  address: string;
  symbol: string;
  name: string;
} {
  return {
    address: side.address,
    symbol: side.symbol,
    name: side.name,
  };
}

export interface EthereumTxnWindow {
  buys: number | null;
  sells: number | null;
}

export interface EthereumPairWindows {
  price_change_m5?: number;
  price_change_h1?: number;
  price_change_h6?: number;
  price_change_h24?: number;
  volume_usd_m5?: number;
  volume_usd_h1?: number;
  volume_usd_h6?: number;
  txns_m5?: EthereumTxnWindow;
  txns_h1?: EthereumTxnWindow;
  txns_h6?: EthereumTxnWindow;
  labels?: string[];
  liquidity_base?: number;
  liquidity_quote?: number;
  /** Published DexScreener boosts.active. Omitted when the pair does not publish it. */
  boosts_active?: number;
  pair_created_at?: number;
  age_days?: number;
  market_cap?: number;
  fdv?: number;
}

function optionalTxnWindow(
  pair: DexScreenerPairSummary,
  key: "m5" | "h1" | "h6",
): EthereumTxnWindow | undefined {
  const window = pair.txns?.[key];
  if (!window) return undefined;
  const buys = finiteNumber(window.buys);
  const sells = finiteNumber(window.sells);
  if (buys === undefined && sells === undefined) return undefined;
  return { buys: buys ?? null, sells: sells ?? null };
}

function publishedLabels(pair: DexScreenerPairSummary): string[] | undefined {
  if (!Array.isArray(pair.labels)) return undefined;
  const labels = pair.labels.filter(
    (label) => typeof label === "string" && label.trim() !== "",
  );
  return labels.length > 0 ? labels : undefined;
}

/**
 * Published DexScreener windows, labels, reserves, and pair age.
 * Missing figures are omitted. pair_created_at is milliseconds.
 * age_days is not scored as zero when creation time is absent.
 */
export function ethereumPairWindows(
  pair: DexScreenerPairSummary,
  nowMs: number = Date.now(),
): EthereumPairWindows {
  const createdMs = pairCreatedMs(pair);
  const age = createdMs === undefined ? undefined : ageInDays(createdMs, nowMs);
  const changeM5 = finiteNumber(pair.priceChange?.m5);
  const changeH1 = finiteNumber(pair.priceChange?.h1);
  const changeH6 = finiteNumber(pair.priceChange?.h6);
  const change = finiteNumber(pair.priceChange?.h24);
  const volumeM5 = finiteNumber(pair.volume?.m5);
  const volumeH1 = finiteNumber(pair.volume?.h1);
  const volumeH6 = finiteNumber(pair.volume?.h6);
  const txnsM5 = optionalTxnWindow(pair, "m5");
  const txnsH1 = optionalTxnWindow(pair, "h1");
  const txnsH6 = optionalTxnWindow(pair, "h6");
  const labels = publishedLabels(pair);
  const liquidityBase = finiteNumber(pair.liquidity?.base);
  const liquidityQuote = finiteNumber(pair.liquidity?.quote);
  const boostsActive = finiteNumber(pair.boostsActive);
  const marketCap = finiteNumber(pair.marketCap);
  const fdv = finiteNumber(pair.fdv);
  return {
    ...(changeM5 !== undefined ? { price_change_m5: changeM5 } : {}),
    ...(changeH1 !== undefined ? { price_change_h1: changeH1 } : {}),
    ...(changeH6 !== undefined ? { price_change_h6: changeH6 } : {}),
    ...(change !== undefined ? { price_change_h24: change } : {}),
    ...(volumeM5 !== undefined ? { volume_usd_m5: volumeM5 } : {}),
    ...(volumeH1 !== undefined ? { volume_usd_h1: volumeH1 } : {}),
    ...(volumeH6 !== undefined ? { volume_usd_h6: volumeH6 } : {}),
    ...(txnsM5 ? { txns_m5: txnsM5 } : {}),
    ...(txnsH1 ? { txns_h1: txnsH1 } : {}),
    ...(txnsH6 ? { txns_h6: txnsH6 } : {}),
    ...(labels ? { labels } : {}),
    ...(liquidityBase !== undefined ? { liquidity_base: liquidityBase } : {}),
    ...(liquidityQuote !== undefined ? { liquidity_quote: liquidityQuote } : {}),
    ...(boostsActive !== undefined ? { boosts_active: boostsActive } : {}),
    ...(createdMs !== undefined ? { pair_created_at: createdMs } : {}),
    ...(age !== undefined ? { age_days: roundDays(age) } : {}),
    ...(marketCap !== undefined ? { market_cap: marketCap } : {}),
    ...(fdv !== undefined ? { fdv } : {}),
  };
}

export interface EthereumRankedPair extends EthereumPairWindows {
  pair_address: string;
  dex_id: string;
  url: string;
  base_token: { address: string; symbol: string; name: string };
  quote_token: { address: string; symbol: string; name: string };
  price_usd?: number;
  volume_usd_h24?: number;
  liquidity_usd?: number;
  tx_count_h24?: number;
}

export function rankEthereumWethPairs(
  pairs: readonly DexScreenerPairSummary[],
  sort: RankSort,
  limit: number,
): EthereumRankedPair[] {
  const scored: Array<{ pair: DexScreenerPairSummary; metric: number }> = [];
  for (const pair of pairs) {
    const metric = ethereumPairMetric(pair, sort);
    if (metric === undefined) continue;
    scored.push({ pair, metric });
  }
  scored.sort((a, b) => {
    const delta = b.metric - a.metric;
    if (delta !== 0) return delta;
    return a.pair.pairAddress.localeCompare(b.pair.pairAddress);
  });

  return scored.slice(0, limit).map(({ pair, metric }) => {
    const volume = sort === "volume" ? metric : ethereumPairMetric(pair, "volume");
    const liquidity =
      sort === "liquidity" ? metric : ethereumPairMetric(pair, "liquidity");
    const txCount = sort === "tx_count" ? metric : ethereumPairMetric(pair, "tx_count");
    const px = priceUsd(pair);
    return {
      pair_address: pair.pairAddress,
      dex_id: pair.dexId,
      url: pair.url,
      base_token: publicSide(pair.baseToken),
      quote_token: publicSide(pair.quoteToken),
      ...(px !== undefined ? { price_usd: px } : {}),
      ...(volume !== undefined ? { volume_usd_h24: volume } : {}),
      ...(liquidity !== undefined ? { liquidity_usd: liquidity } : {}),
      ...(txCount !== undefined ? { tx_count_h24: txCount } : {}),
      ...ethereumPairWindows(pair),
    };
  });
}

export interface EthereumRankedToken {
  address: string;
  symbol: string;
  name: string;
  pair_count: number;
  volume_usd_h24?: number;
  liquidity_usd?: number;
  tx_count_h24?: number;
  /** h24 change on the pair with the largest selected metric. Not volume-weighted. */
  best_pair_price_change_h24?: number;
}

export function aggregateEthereumWethTokens(
  pairs: readonly DexScreenerPairSummary[],
  sort: RankSort,
  limit: number,
  anchors: ReadonlyMap<string, string> = WETH_ANCHORS,
): EthereumRankedToken[] {
  const key = metricKey(sort);
  const buckets = new Map<
    string,
    {
      address: string;
      symbol: string;
      name: string;
      sum: number;
      pair_count: number;
      bestMetric: number;
      bestChange?: number;
    }
  >();

  for (const pair of pairs) {
    const token = counterpart(pair, anchors);
    if (!token) continue;
    const metric = ethereumPairMetric(pair, sort);
    if (metric === undefined) continue;
    const change = finiteNumber(pair.priceChange?.h24);
    const existing = buckets.get(token.address);
    if (!existing) {
      buckets.set(token.address, {
        address: token.address,
        symbol: token.symbol,
        name: token.name,
        sum: metric,
        pair_count: 1,
        bestMetric: metric,
        ...(change !== undefined ? { bestChange: change } : {}),
      });
      continue;
    }
    existing.sum += metric;
    existing.pair_count += 1;
    if (metric > existing.bestMetric) {
      existing.bestMetric = metric;
      if (change !== undefined) existing.bestChange = change;
      else delete existing.bestChange;
    }
    if (!existing.symbol && token.symbol) existing.symbol = token.symbol;
    if (!existing.name && token.name) existing.name = token.name;
  }

  return [...buckets.values()]
    .sort((a, b) => {
      const delta = b.sum - a.sum;
      if (delta !== 0) return delta;
      return a.address.localeCompare(b.address);
    })
    .slice(0, limit)
    .map((row) => ({
      address: row.address,
      symbol: row.symbol,
      name: row.name,
      [key]: row.sum,
      pair_count: row.pair_count,
      ...(row.bestChange !== undefined
        ? { best_pair_price_change_h24: row.bestChange }
        : {}),
    }));
}

export interface EthereumHoneypotRow {
  address: string;
  symbol: string;
  name: string;
  liquidity_usd: number;
  volume_usd_h24: number;
  price_usd?: number;
  flags: string[];
  confidence: "low";
  method: string;
  disclaimer: string;
}

function honeypotFlags(liquidity: number, volume: number): string[] {
  const flags: string[] = [];
  if (liquidity < 1000 && volume > 10_000) flags.push("high_volume_low_liquidity");
  if (liquidity < 100) flags.push("dust_liquidity");
  return flags;
}

export function screenEthereumWethHoneypots(
  pairs: readonly DexScreenerPairSummary[],
  limit: number,
  anchors: ReadonlyMap<string, string> = WETH_ANCHORS,
  method: string = HONEYPOT_METHOD,
): EthereumHoneypotRow[] {
  const byAddress = new Map<string, EthereumHoneypotRow>();

  for (const pair of pairs) {
    const token = counterpart(pair, anchors);
    if (!token) continue;
    if (CORE_ETHEREUM_SKIP.has(token.address)) continue;
    const volume = ethereumPairMetric(pair, "volume");
    const liquidity = ethereumPairMetric(pair, "liquidity");
    if (volume === undefined || liquidity === undefined) continue;
    const flags = honeypotFlags(liquidity, volume);
    if (flags.length === 0) continue;
    const px = priceUsd(pair);
    const row: EthereumHoneypotRow = {
      address: token.address,
      symbol: token.symbol,
      name: token.name,
      liquidity_usd: liquidity,
      volume_usd_h24: volume,
      ...(px !== undefined ? { price_usd: px } : {}),
      flags,
      confidence: "low",
      method,
      disclaimer: HONEYPOT_DISCLAIMER,
    };
    const previous = byAddress.get(token.address);
    if (!previous || liquidity < previous.liquidity_usd) {
      byAddress.set(token.address, row);
    }
  }

  return [...byAddress.values()]
    .sort((a, b) => {
      const delta = a.liquidity_usd - b.liquidity_usd;
      if (delta !== 0) return delta;
      return a.address.localeCompare(b.address);
    })
    .slice(0, limit);
}

interface LoadedQuotePairs {
  pairs: DexScreenerPairSummary[];
  source_error: string | null;
  partial: boolean;
  universe: EthereumQuoteUniverse;
}

function dedupePairs(pairs: readonly DexScreenerPairSummary[]): DexScreenerPairSummary[] {
  const seen = new Set<string>();
  const out: DexScreenerPairSummary[] = [];
  for (const pair of pairs) {
    const key = pair.pairAddress.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(pair);
  }
  return out;
}

async function loadEthereumWethPairs(
  config: Pick<AppConfig, "httpTimeoutMs">,
  options: DexScreenerFetchOptions = {},
): Promise<LoadedQuotePairs> {
  const result = await getDexScreenerTokenPairs(config, ETHEREUM_WETH_ANCHOR, {
    chainId: "ethereum",
    ...options,
  });
  if (!result.ok) {
    return { pairs: [], source_error: result.reason, partial: false, universe: "weth" };
  }
  return { pairs: result.data.pairs, source_error: null, partial: false, universe: "weth" };
}

async function loadAnchoredPairs(
  config: Pick<AppConfig, "httpTimeoutMs">,
  anchors: readonly { symbol: string; address: string }[],
  universe: Exclude<EthereumQuoteUniverse, "weth">,
  options: DexScreenerFetchOptions = {},
): Promise<LoadedQuotePairs> {
  const errors: string[] = [];
  const pairs: DexScreenerPairSummary[] = [];
  let succeeded = 0;
  for (const anchor of anchors) {
    const result = await getDexScreenerTokenPairs(config, anchor.address, {
      chainId: "ethereum",
      ...options,
    });
    if (!result.ok) {
      errors.push(`${anchor.symbol}: ${result.reason}`);
      continue;
    }
    succeeded += 1;
    pairs.push(...result.data.pairs);
  }
  return {
    pairs: dedupePairs(pairs),
    source_error: errors.length > 0 ? errors.join("; ") : null,
    partial: errors.length > 0 && succeeded > 0,
    universe,
  };
}

export async function loadEthereumQuotePairs(
  config: Pick<AppConfig, "httpTimeoutMs">,
  quotes: unknown,
  options: DexScreenerFetchOptions = {},
): Promise<LoadedQuotePairs> {
  const universe = parseEthereumQuotes(quotes);
  if (universe === "weth") return loadEthereumWethPairs(config, options);
  const anchors =
    universe === "major"
      ? ETHEREUM_MAJOR_QUOTE_ANCHORS
      : ETHEREUM_EXTENDED_QUOTE_ANCHORS;
  return loadAnchoredPairs(config, anchors, universe, options);
}

function usablePairs(loaded: LoadedQuotePairs): boolean {
  return loaded.source_error === null || loaded.partial;
}

function ethereumEnvelope(loaded: LoadedQuotePairs) {
  return {
    chain: "ethereum" as const,
    chainId: ETHEREUM_CHAIN_ID,
    researchOnly: true as const,
    signing: false as const,
    universe: loaded.universe,
    anchors: anchorAddresses(loaded.universe),
    anchor_address: ETHEREUM_WETH_ANCHOR,
    partial: loaded.partial,
    source: "dexscreener" as const,
    source_error: loaded.source_error,
    rankingKind: HEURISTIC_SCORE_HONESTY.scoreKind,
    settlementGrade: HEURISTIC_SCORE_HONESTY.settlementGrade,
  };
}

function partialNote(base: string, loaded: LoadedQuotePairs): string {
  if (!loaded.partial) return base;
  return `${base} One or more anchor reads failed, so this list is partial and was not treated as empty.`;
}

export async function ethereumTopPairs(
  config: Pick<AppConfig, "httpTimeoutMs">,
  args: { sort_by?: unknown; limit?: unknown; quotes?: unknown },
  fetchOptions: DexScreenerFetchOptions = {},
) {
  const sortBy = asSort(args.sort_by);
  const limit = clampLimit(args.limit, 20, 100);
  const loaded = await loadEthereumQuotePairs(config, args.quotes, fetchOptions);
  const note =
    loaded.universe === "extended"
      ? EXTENDED_PAIRS_NOTE
      : loaded.universe === "major"
        ? MAJOR_PAIRS_NOTE
        : PAIRS_NOTE;
  return {
    ...ethereumEnvelope(loaded),
    sort_by: sortBy,
    pairs: usablePairs(loaded)
      ? rankEthereumWethPairs(loaded.pairs, sortBy, limit)
      : [],
    note: partialNote(note, loaded),
  };
}

export async function ethereumTopTokens(
  config: Pick<AppConfig, "httpTimeoutMs">,
  args: { sort_by?: unknown; limit?: unknown; quotes?: unknown },
  fetchOptions: DexScreenerFetchOptions = {},
) {
  const sortBy = asSort(args.sort_by);
  const limit = clampLimit(args.limit, 20, 100);
  const loaded = await loadEthereumQuotePairs(config, args.quotes, fetchOptions);
  const anchors = anchorsFor(loaded.universe);
  const note =
    loaded.universe === "extended"
      ? EXTENDED_TOKENS_NOTE
      : loaded.universe === "major"
        ? MAJOR_TOKENS_NOTE
        : TOKENS_NOTE;
  return {
    ...ethereumEnvelope(loaded),
    sort_by: sortBy,
    tokens: usablePairs(loaded)
      ? aggregateEthereumWethTokens(loaded.pairs, sortBy, limit, anchors)
      : [],
    note: partialNote(note, loaded),
  };
}

export async function ethereumHoneypots(
  config: Pick<AppConfig, "httpTimeoutMs">,
  args: { limit?: unknown; quotes?: unknown },
  fetchOptions: DexScreenerFetchOptions = {},
) {
  const limit = clampLimit(args.limit, 20, 50);
  const loaded = await loadEthereumQuotePairs(config, args.quotes, fetchOptions);
  const method =
    loaded.universe === "extended"
      ? EXTENDED_HONEYPOT_METHOD
      : loaded.universe === "major"
        ? MAJOR_HONEYPOT_METHOD
        : HONEYPOT_METHOD;
  const honeypotNote =
    loaded.universe === "extended"
      ? EXTENDED_HONEYPOT_NOTE
      : loaded.universe === "major"
        ? MAJOR_HONEYPOT_NOTE
        : HONEYPOT_NOTE;
  const honeypots = usablePairs(loaded)
    ? screenEthereumWethHoneypots(loaded.pairs, limit, anchorsFor(loaded.universe), method)
    : [];
  return {
    ...ethereumEnvelope(loaded),
    honeypots,
    count: honeypots.length,
    confidence: "low" as const,
    method,
    disclaimer: HONEYPOT_DISCLAIMER,
    note: partialNote(honeypotNote, loaded),
    ...HEURISTIC_SCORE_HONESTY,
  };
}

const YOUNG_VOLUME_RATIO = 20;
const HIGH_VOLUME_RATIO = 50;
const THIN_LIQUIDITY_USD = 500;
const THIN_MAX_AGE_DAYS = 3;
const THIN_MIN_TXNS = 50;
const DAY_MS = 86_400_000;

const ETHEREUM_SCAM_METHOD =
  "DexScreener WETH-pool screen: young pairs with high volume/liquidity, and thin liquidity with high buy/sell activity. LP-burn alerts are omitted.";

const ETHEREUM_SCAM_NOTE =
  "Heuristic DexScreener screen of pools that include Ethereum WETH. Not an ABI scan, not PulseX, and not a confirmed scam. " +
  "LP-burn alerts are omitted on this path and are not treated as clean. minBurnUsd is accepted and ignored. " +
  WETH_FORK_NOTE;

export interface EthereumScamAlert {
  type: "high_volume_low_liquidity_young_pair" | "thin_liquidity_high_activity";
  severity: "medium" | "high";
  message: string;
  pair: string;
  tokenHints: string[];
  evidence: Record<string, unknown>;
  confidence: "low";
}

function clampDays(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return 14;
  return Math.min(90, Math.max(1, parsed));
}

/** DexScreener pairCreatedAt is milliseconds when it is greater than 1e12. */
function pairCreatedMs(pair: DexScreenerPairSummary): number | undefined {
  const raw = pair.pairCreatedAt;
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) return undefined;
  return raw > 1e12 ? raw : raw * 1000;
}

function ageInDays(createdMs: number, nowMs: number): number | undefined {
  const age = (nowMs - createdMs) / DAY_MS;
  if (!Number.isFinite(age) || age < 0) return undefined;
  return age;
}

function roundDays(age: number): number {
  return Math.round(age * 100) / 100;
}

function h24TradeCounts(
  pair: DexScreenerPairSummary,
): { buys: number; sells: number } | undefined {
  const window = pair.txns?.h24;
  if (!window) return undefined;
  const buys = finiteNumber(window.buys);
  const sells = finiteNumber(window.sells);
  if (buys === undefined || sells === undefined) return undefined;
  return { buys, sells };
}

/**
 * Pure WETH-pool screen. Missing volume, liquidity, age, buys, or sells are
 * skipped. Nothing here substitutes 0 or 1, and nothing here emits an LP burn.
 */
export function screenEthereumWethScamAlerts(
  pairs: readonly DexScreenerPairSummary[],
  options: {
    maxAgeDays?: unknown;
    first?: unknown;
    nowMs?: number;
    anchors?: ReadonlyMap<string, string>;
  } = {},
): EthereumScamAlert[] {
  const maxAgeDays = clampDays(options.maxAgeDays);
  const first = clampLimit(options.first, 25, 50);
  const nowMs = options.nowMs ?? Date.now();
  const anchors = options.anchors ?? WETH_ANCHORS;
  const thinAgeCap = Math.min(THIN_MAX_AGE_DAYS, maxAgeDays);
  const alerts: EthereumScamAlert[] = [];

  for (const pair of pairs) {
    const token = counterpart(pair, anchors);
    if (!token) continue;
    if (CORE_ETHEREUM_SKIP.has(token.address)) continue;

    const createdMs = pairCreatedMs(pair);
    const age = createdMs === undefined ? undefined : ageInDays(createdMs, nowMs);
    const volume = ethereumPairMetric(pair, "volume");
    const liquidity = ethereumPairMetric(pair, "liquidity");
    const hints = [token.symbol, anchorHint(pair, anchors)].filter((item) => item !== "");

    if (
      age !== undefined &&
      age <= maxAgeDays &&
      volume !== undefined &&
      liquidity !== undefined &&
      liquidity > 0 &&
      volume / liquidity >= YOUNG_VOLUME_RATIO
    ) {
      const ratio = volume / liquidity;
      alerts.push({
        type: "high_volume_low_liquidity_young_pair",
        severity: ratio >= HIGH_VOLUME_RATIO ? "high" : "medium",
        message: `Young pair with volume/liquidity ratio ~${ratio.toFixed(1)}x.`,
        pair: pair.pairAddress,
        tokenHints: hints,
        evidence: {
          tokenAddress: token.address,
          ageDays: roundDays(age),
          volume_usd_h24: volume,
          liquidity_usd: liquidity,
          volumeToLiquidity: ratio,
        },
        confidence: "low",
      });
    }

    const counts = h24TradeCounts(pair);
    if (
      age !== undefined &&
      age <= thinAgeCap &&
      liquidity !== undefined &&
      liquidity < THIN_LIQUIDITY_USD &&
      counts !== undefined &&
      counts.buys + counts.sells >= THIN_MIN_TXNS
    ) {
      alerts.push({
        type: "thin_liquidity_high_activity",
        severity: "medium",
        message:
          "Very new pair with thin USD liquidity but elevated buy and sell count.",
        pair: pair.pairAddress,
        tokenHints: hints,
        evidence: {
          tokenAddress: token.address,
          ageDays: roundDays(age),
          liquidity_usd: liquidity,
          buys: counts.buys,
          sells: counts.sells,
          tx_count_h24: counts.buys + counts.sells,
        },
        confidence: "low",
      });
    }
  }

  alerts.sort((a, b) => {
    const rank = { high: 2, medium: 1 };
    const delta = rank[b.severity] - rank[a.severity];
    if (delta !== 0) return delta;
    const pairDelta = a.pair.localeCompare(b.pair);
    if (pairDelta !== 0) return pairDelta;
    return a.type.localeCompare(b.type);
  });
  return alerts.slice(0, first);
}

export async function ethereumScamAlerts(
  config: Pick<AppConfig, "httpTimeoutMs">,
  args: {
    first?: unknown;
    maxAgeDays?: unknown;
    minBurnUsd?: unknown;
    nowMs?: number;
    quotes?: unknown;
  } = {},
  fetchOptions: DexScreenerFetchOptions = {},
) {
  const loaded = await loadEthereumQuotePairs(config, args.quotes, fetchOptions);
  const method =
    loaded.universe === "extended"
      ? EXTENDED_SCAM_METHOD
      : loaded.universe === "major"
        ? MAJOR_SCAM_METHOD
        : ETHEREUM_SCAM_METHOD;
  const scamNote =
    loaded.universe === "extended"
      ? EXTENDED_SCAM_NOTE
      : loaded.universe === "major"
        ? MAJOR_SCAM_NOTE
        : ETHEREUM_SCAM_NOTE;
  const alerts = usablePairs(loaded)
    ? screenEthereumWethScamAlerts(loaded.pairs, {
        maxAgeDays: args.maxAgeDays,
        first: args.first,
        nowMs: args.nowMs,
        anchors: anchorsFor(loaded.universe),
      })
    : [];
  return {
    ...ethereumEnvelope(loaded),
    alerts,
    count: alerts.length,
    method,
    note: partialNote(scamNote, loaded),
    minBurnUsdIgnored: true as const,
    lpBurnAlerts: "omitted" as const,
    ...HEURISTIC_SCORE_HONESTY,
  };
}
