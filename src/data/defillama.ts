/**
 * DefiLlama open API client (no API key).
 * Docs: https://defillama.com/docs/api
 * Base: https://api.llama.fi
 *
 * PulseChain chain row name: "PulseChain" (v2/chains).
 * Protocol-level chain key: "Pulse" (protocols[].chains / chainTvls).
 * Fail-soft: network/HTTP errors return structured soft failures.
 */

import type { AppConfig } from "../types.js";

/** Official DefiLlama open API base (no key required). */
export const DEFILLAMA_API_BASE = "https://api.llama.fi" as const;

/** Chain name on `/v2/chains` (and historical TVL paths). */
export const DEFILLAMA_CHAIN_NAME = "PulseChain" as const;

/**
 * Protocol list uses short name "Pulse" for PulseChain (not "PulseChain").
 * Match case-insensitively against chains[] and chainTvls keys.
 */
export const DEFILLAMA_PROTOCOL_CHAIN = "Pulse" as const;

export interface DefiLlamaSoftFail {
  ok: false;
  source: "defillama";
  reason: string;
  status?: number;
  path?: string;
}

export interface DefiLlamaSuccess<T> {
  ok: true;
  source: "defillama";
  data: T;
  /** Always true — TVL figures are third-party advisory estimates. */
  advisory: true;
}

export type DefiLlamaResult<T> = DefiLlamaSuccess<T> | DefiLlamaSoftFail;

export interface PulseChainTvlSummary {
  name: string;
  gecko_id?: string | null;
  tokenSymbol?: string | null;
  cmcId?: string | null;
  tvl: number | null;
  chainId?: number | string | null;
  /** ISO timestamp of this snapshot (local clock). */
  asOf: string;
  note: string;
}

export interface PulseChainProtocolSummary {
  name: string;
  slug: string;
  category?: string | null;
  /** Protocol TVL attributed to Pulse (from chainTvls when available). */
  pulseTvl: number | null;
  /** Global protocol TVL (all chains) when reported. */
  totalTvl: number | null;
  url?: string | null;
  twitter?: string | null;
}

export interface PulseChainProtocolsPayload {
  chainFilter: string;
  protocolCount: number;
  protocols: PulseChainProtocolSummary[];
  asOf: string;
  note: string;
}

type DexFetch = typeof fetch;

export interface DefiLlamaFetchOptions {
  timeoutMs?: number;
  fetchImpl?: DexFetch;
}

// ---------------------------------------------------------------------------
// URL builders (pure / unit-testable)
// ---------------------------------------------------------------------------

export function buildDefiLlamaChainsUrl(
  base: string = DEFILLAMA_API_BASE,
): string {
  return `${base.replace(/\/$/, "")}/v2/chains`;
}

export function buildDefiLlamaProtocolsUrl(
  base: string = DEFILLAMA_API_BASE,
): string {
  return `${base.replace(/\/$/, "")}/protocols`;
}

/** Exact `/v2/chains` name for Ethereum mainnet. Not EthereumClassic. */
export const DEFILLAMA_ETHEREUM_CHAIN = "Ethereum" as const;

/** Coin charts live on a different host from chain TVL. */
export const DEFILLAMA_COINS_API_BASE = "https://coins.llama.fi" as const;

/** PulseX overview reads 8 day rows. The Ethereum TVL window matches that length. */
export const ETHEREUM_MARKET_TVL_DAYS = 8;

export function buildDefiLlamaHistoricalChainTvlUrl(
  chain: string = DEFILLAMA_ETHEREUM_CHAIN,
  base: string = DEFILLAMA_API_BASE,
): string {
  return `${base.replace(/\/$/, "")}/v2/historicalChainTvl/${encodeURIComponent(chain)}`;
}

export function buildDefiLlamaCoinChartUrl(
  address: string,
  span: number,
  start: number,
  base: string = DEFILLAMA_COINS_API_BASE,
): string {
  const coin = `ethereum:${address.toLowerCase()}`;
  const url = new URL(
    `${base.replace(/\/$/, "")}/chart/${coin}`,
  );
  url.searchParams.set("start", String(start));
  url.searchParams.set("span", String(span));
  url.searchParams.set("period", "1d");
  return url.toString();
}

/** Stablecoin chain rows live on a different host from chain TVL. */
export const DEFILLAMA_STABLECOINS_API_BASE =
  "https://stablecoins.llama.fi" as const;

/**
 * Ethereum DEX overview. Chart arrays are excluded at the request.
 * Protocol rows in the body are not copied into the tool result.
 */
export function buildDefiLlamaDexOverviewUrl(
  chain: string = DEFILLAMA_ETHEREUM_CHAIN,
  base: string = DEFILLAMA_API_BASE,
): string {
  return `${base.replace(/\/$/, "")}/overview/dexs/${encodeURIComponent(chain)}?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true`;
}

/**
 * Ethereum options overview. Chart arrays are excluded at the request.
 * Protocol rows in the body are not copied into the tool result.
 */
export function buildDefiLlamaOptionsOverviewUrl(
  chain: string = DEFILLAMA_ETHEREUM_CHAIN,
  base: string = DEFILLAMA_API_BASE,
): string {
  return `${base.replace(/\/$/, "")}/overview/options/${encodeURIComponent(chain)}?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true`;
}

/**
 * Ethereum DEX aggregator overview. Not PulseX and not the volume_24h field.
 * Protocol rows in the body are not copied into the tool result.
 */
export function buildDefiLlamaAggregatorsOverviewUrl(
  chain: string = DEFILLAMA_ETHEREUM_CHAIN,
  base: string = DEFILLAMA_API_BASE,
): string {
  return `${base.replace(/\/$/, "")}/overview/aggregators/${encodeURIComponent(chain)}?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true`;
}

/**
 * Ethereum bridge overview. Chart arrays are excluded at the request.
 * This is not an OmniBridge relay and not the volume_24h field.
 */
export function buildDefiLlamaBridgesOverviewUrl(
  chain: string = DEFILLAMA_ETHEREUM_CHAIN,
  base: string = DEFILLAMA_API_BASE,
): string {
  return `${base.replace(/\/$/, "")}/overview/bridges/${encodeURIComponent(chain)}?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true`;
}

/** Ethereum fees overview. Not a gas quote and not a transaction. */
export function buildDefiLlamaFeesOverviewUrl(
  chain: string = DEFILLAMA_ETHEREUM_CHAIN,
  base: string = DEFILLAMA_API_BASE,
): string {
  return `${base.replace(/\/$/, "")}/overview/fees/${encodeURIComponent(chain)}?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true`;
}

/**
 * Ethereum derivatives overview. Chart arrays are excluded at the request.
 * Protocol rows in the body are capped later. This is not options notional.
 */
export function buildDefiLlamaDerivativesOverviewUrl(
  chain: string = DEFILLAMA_ETHEREUM_CHAIN,
  base: string = DEFILLAMA_API_BASE,
): string {
  return `${base.replace(/\/$/, "")}/overview/derivatives/${encodeURIComponent(chain)}?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true`;
}

export function buildDefiLlamaStablecoinChainsUrl(
  base: string = DEFILLAMA_STABLECOINS_API_BASE,
): string {
  return `${base.replace(/\/$/, "")}/stablecoinchains`;
}

/** Per-asset USD circulation. Prices are left off; this is not a quote. */
export function buildDefiLlamaStablecoinsUrl(
  base: string = DEFILLAMA_STABLECOINS_API_BASE,
): string {
  return `${base.replace(/\/$/, "")}/stablecoins?includePrices=false`;
}

/**
 * Chain-total stablecoin history. The tool keeps the last 8 USD points.
 * Per-asset series are not requested.
 */
export function buildDefiLlamaStablecoinChartUrl(
  chain: string = DEFILLAMA_ETHEREUM_CHAIN,
  base: string = DEFILLAMA_STABLECOINS_API_BASE,
): string {
  return `${base.replace(/\/$/, "")}/stablecoincharts/${encodeURIComponent(chain)}`;
}

/** Yield pools live on a different host. The tool copies a capped Ethereum slice. */
export const DEFILLAMA_YIELDS_API_BASE = "https://yields.llama.fi" as const;

export function buildDefiLlamaYieldsUrl(
  base: string = DEFILLAMA_YIELDS_API_BASE,
): string {
  return `${base.replace(/\/$/, "")}/pools`;
}

/** Public protocol rows copied into an Ethereum overview section. */
export const ETHEREUM_PROTOCOL_LEADER_CAP = 8;

// ---------------------------------------------------------------------------
// Normalization (pure / unit-testable)
// ---------------------------------------------------------------------------

function asRecord(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

function numOrNull(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) {
    return Number(v);
  }
  return null;
}

function strOrNull(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

/** True when a DefiLlama chain label refers to PulseChain. Pure. */
export function isPulseChainLabel(label: string): boolean {
  const n = label.trim().toLowerCase();
  return n === "pulse" || n === "pulsechain" || n.startsWith("pulse-");
}

/**
 * Extract Pulse-attributed TVL from a protocol's chainTvls map.
 * Prefers exact "Pulse", then any key matching isPulseChainLabel (not staking/borrowed double-count primary).
 * Pure.
 */
export function extractPulseChainTvlFromChainTvls(
  chainTvls: unknown,
): number | null {
  const rec = asRecord(chainTvls);
  if (!rec) return null;
  if (typeof rec.Pulse === "number" && Number.isFinite(rec.Pulse)) {
    return rec.Pulse;
  }
  // Prefer bare chain keys over Pulse-staking / Pulse-borrowed
  let best: number | null = null;
  for (const [k, v] of Object.entries(rec)) {
    if (!isPulseChainLabel(k)) continue;
    // Skip double-count / side buckets when bare Pulse missing
    if (/staking|borrowed|pool2|vesting/i.test(k)) continue;
    const n = numOrNull(v);
    if (n != null && (best == null || n > best)) best = n;
  }
  if (best != null) return best;
  // Fallback: sum non-negative Pulse-* keys excluding borrowed
  let sum = 0;
  let any = false;
  for (const [k, v] of Object.entries(rec)) {
    if (!isPulseChainLabel(k)) continue;
    if (/borrowed/i.test(k)) continue;
    const n = numOrNull(v);
    if (n != null && n >= 0) {
      sum += n;
      any = true;
    }
  }
  return any ? sum : null;
}

/** Find PulseChain row in /v2/chains array. Pure. */
export function findPulseChainRow(body: unknown): Record<string, unknown> | null {
  if (!Array.isArray(body)) return null;
  for (const item of body) {
    const rec = asRecord(item);
    if (!rec) continue;
    const name = strOrNull(rec.name);
    if (name && isPulseChainLabel(name) && name.toLowerCase() !== "pulsechain-testnet") {
      // Prefer exact PulseChain name
      if (name === DEFILLAMA_CHAIN_NAME || name.toLowerCase() === "pulsechain") {
        return rec;
      }
    }
  }
  // Second pass: any Pulse* chain that isn't a side product
  for (const item of body) {
    const rec = asRecord(item);
    if (!rec) continue;
    const name = strOrNull(rec.name);
    if (name && name.toLowerCase() === "pulsechain") return rec;
  }
  return null;
}

/** Normalize chain TVL snapshot. Pure. */
export function normalizePulseChainTvl(
  body: unknown,
  asOf: string = new Date().toISOString(),
): PulseChainTvlSummary | null {
  const rec = findPulseChainRow(body);
  if (!rec) return null;
  return {
    name: strOrNull(rec.name) ?? DEFILLAMA_CHAIN_NAME,
    gecko_id: strOrNull(rec.gecko_id),
    tokenSymbol: strOrNull(rec.tokenSymbol),
    cmcId: strOrNull(rec.cmcId) ?? (rec.cmcId != null ? String(rec.cmcId) : null),
    tvl: numOrNull(rec.tvl),
    chainId: rec.chainId as number | string | null | undefined ?? null,
    asOf,
    note:
      "DefiLlama chain TVL is a third-party estimate (advisory). " +
      "Not on-chain consensus; lags and methodology differ from explorer/subgraph figures.",
  };
}

export interface EthereumChainTvlSummary {
  chain: "ethereum";
  chainId: 1;
  name: string;
  tvl: number | null;
  note: string;
}

const ETHEREUM_CHAIN_TVL_NOTE =
  "DefiLlama Ethereum chain TVL, not PulseChain. Advisory third-party estimate.";

/**
 * Exact-name Ethereum row from /v2/chains.
 * EthereumClassic and EthereumPoW do not match. Pure.
 */
export function normalizeEthereumChainTvl(
  body: unknown,
): EthereumChainTvlSummary | null {
  const rec = findNamedChainRow(body, DEFILLAMA_ETHEREUM_CHAIN);
  if (!rec) return null;
  return {
    chain: "ethereum",
    chainId: 1,
    name: strOrNull(rec.name) ?? DEFILLAMA_ETHEREUM_CHAIN,
    tvl: numOrNull(rec.tvl),
    note: ETHEREUM_CHAIN_TVL_NOTE,
  };
}

/**
 * Filter + rank protocols with Pulse exposure.
 * Pure. Sorts by pulseTvl desc.
 */
export function normalizePulseChainProtocols(
  body: unknown,
  options: { limit?: number; category?: string } = {},
  asOf: string = new Date().toISOString(),
): PulseChainProtocolsPayload {
  const limit = Math.min(Math.max(options.limit ?? 20, 1), 100);
  const catFilter = options.category?.trim().toLowerCase();
  const out: PulseChainProtocolSummary[] = [];

  if (Array.isArray(body)) {
    for (const item of body) {
      const rec = asRecord(item);
      if (!rec) continue;
      const chains = Array.isArray(rec.chains)
        ? rec.chains.filter((c): c is string => typeof c === "string")
        : [];
      const onPulse =
        chains.some((c) => isPulseChainLabel(c)) ||
        extractPulseChainTvlFromChainTvls(rec.chainTvls) != null;
      if (!onPulse) continue;

      const category = strOrNull(rec.category);
      if (catFilter && (category ?? "").toLowerCase() !== catFilter) continue;

      const pulseTvl = extractPulseChainTvlFromChainTvls(rec.chainTvls);
      out.push({
        name: strOrNull(rec.name) ?? "unknown",
        slug: strOrNull(rec.slug) ?? "",
        category,
        pulseTvl,
        totalTvl: numOrNull(rec.tvl),
        url: strOrNull(rec.url),
        twitter: strOrNull(rec.twitter),
      });
    }
  }

  out.sort((a, b) => (b.pulseTvl ?? -1) - (a.pulseTvl ?? -1));
  const sliced = out.slice(0, limit);

  return {
    chainFilter: DEFILLAMA_PROTOCOL_CHAIN,
    protocolCount: sliced.length,
    protocols: sliced,
    asOf,
    note:
      "DefiLlama protocol TVLs are third-party estimates (advisory). " +
      "Pulse chain key is typically \"Pulse\" (not \"PulseChain\"). " +
      "DEX category filter helps surface DEX-oriented rows; not exhaustive market data.",
  };
}

export interface EthereumProtocolSummary {
  name: string;
  slug: string;
  category?: string | null;
  /** TVL under chainTvls["Ethereum"] only. Never the Pulse figure. */
  ethereumTvl: number;
  totalTvl: number | null;
  url?: string | null;
  twitter?: string | null;
}

export interface EthereumProtocolsPayload {
  chain: "ethereum";
  chainId: 1;
  chainFilter: typeof DEFILLAMA_ETHEREUM_CHAIN;
  protocolCount: number;
  protocols: EthereumProtocolSummary[];
  asOf: string;
  note: string;
}

/** Finite number at the exact chainTvls key "Ethereum". Missing is null, not zero. */
function extractExactEthereumTvl(chainTvls: unknown): number | null {
  const rec = asRecord(chainTvls);
  if (!rec || !Object.prototype.hasOwnProperty.call(rec, DEFILLAMA_ETHEREUM_CHAIN)) {
    return null;
  }
  return numOrNull(rec[DEFILLAMA_ETHEREUM_CHAIN]);
}

/**
 * Protocols with a finite Ethereum TVL.
 * Exact chain name "Ethereum" or exact chainTvls key "Ethereum".
 * Rows without a finite Ethereum TVL are omitted, not scored as zero.
 * Pure. Sorts by ethereumTvl desc.
 */
export function normalizeEthereumProtocols(
  body: unknown,
  options: { limit?: number; category?: string } = {},
  asOf: string = new Date().toISOString(),
): EthereumProtocolsPayload {
  const limit = Math.min(Math.max(options.limit ?? 20, 1), 100);
  const catFilter = options.category?.trim().toLowerCase();
  const out: EthereumProtocolSummary[] = [];

  if (Array.isArray(body)) {
    for (const item of body) {
      const rec = asRecord(item);
      if (!rec) continue;
      const chains = Array.isArray(rec.chains)
        ? rec.chains.filter((c): c is string => typeof c === "string")
        : [];
      const listedOnEthereum = chains.includes(DEFILLAMA_ETHEREUM_CHAIN);
      const ethereumTvl = extractExactEthereumTvl(rec.chainTvls);
      if (!listedOnEthereum && ethereumTvl == null) continue;
      if (ethereumTvl == null) continue;

      const category = strOrNull(rec.category);
      if (catFilter && (category ?? "").toLowerCase() !== catFilter) continue;

      out.push({
        name: strOrNull(rec.name) ?? "unknown",
        slug: strOrNull(rec.slug) ?? "",
        category,
        ethereumTvl,
        totalTvl: numOrNull(rec.tvl),
        url: strOrNull(rec.url),
        twitter: strOrNull(rec.twitter),
      });
    }
  }

  out.sort((a, b) => b.ethereumTvl - a.ethereumTvl);
  const sliced = out.slice(0, limit);

  return {
    chain: "ethereum",
    chainId: 1,
    chainFilter: DEFILLAMA_ETHEREUM_CHAIN,
    protocolCount: sliced.length,
    protocols: sliced,
    asOf,
    note:
      "DefiLlama protocols with Ethereum TVL, not PulseX tokens. " +
      "The tool name defillama_pulsechain_protocols is historical. " +
      "Figures are third-party estimates (advisory).",
  };
}

// ---------------------------------------------------------------------------
// HTTP (fail-soft)
// ---------------------------------------------------------------------------

function softFail(
  reason: string,
  extra: Partial<DefiLlamaSoftFail> = {},
): DefiLlamaSoftFail {
  return { ok: false, source: "defillama", reason, ...extra };
}

export async function defillamaGetJson(
  pathOrUrl: string,
  config: Pick<AppConfig, "httpTimeoutMs">,
  options: DefiLlamaFetchOptions = {},
): Promise<
  | { ok: true; status: number; body: unknown; url: string }
  | { ok: false; reason: string; status?: number; url: string }
> {
  const url = pathOrUrl.startsWith("http")
    ? pathOrUrl
    : `${DEFILLAMA_API_BASE.replace(/\/$/, "")}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;

  const timeoutMs = options.timeoutMs ?? config.httpTimeoutMs ?? 30_000;
  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchImpl(url, {
      signal: controller.signal,
      headers: { accept: "application/json" },
    });
    if (!res.ok) {
      return {
        ok: false,
        reason: `DefiLlama HTTP ${res.status}`,
        status: res.status,
        url,
      };
    }
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      return {
        ok: false,
        reason: "DefiLlama returned invalid JSON",
        status: res.status,
        url,
      };
    }
    return { ok: true, status: res.status, body, url };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return {
        ok: false,
        reason: `DefiLlama request timed out after ${timeoutMs}ms`,
        url,
      };
    }
    return {
      ok: false,
      reason:
        err instanceof Error
          ? `DefiLlama network error: ${err.message}`
          : "DefiLlama network error",
      url,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function getPulseChainTvl(
  config: Pick<AppConfig, "httpTimeoutMs">,
  options: DefiLlamaFetchOptions = {},
): Promise<DefiLlamaResult<PulseChainTvlSummary>> {
  const url = buildDefiLlamaChainsUrl();
  const res = await defillamaGetJson(url, config, options);
  if (!res.ok) {
    return softFail(res.reason, { status: res.status, path: "/v2/chains" });
  }
  const data = normalizePulseChainTvl(res.body);
  if (!data) {
    return softFail("PulseChain row not found in DefiLlama /v2/chains", {
      path: "/v2/chains",
    });
  }
  return { ok: true, source: "defillama", advisory: true, data };
}

export async function getPulseChainProtocols(
  config: Pick<AppConfig, "httpTimeoutMs">,
  options: {
    limit?: number;
    category?: string;
    fetchImpl?: DexFetch;
    timeoutMs?: number;
  } = {},
): Promise<DefiLlamaResult<PulseChainProtocolsPayload>> {
  const url = buildDefiLlamaProtocolsUrl();
  const res = await defillamaGetJson(url, config, options);
  if (!res.ok) {
    return softFail(res.reason, { status: res.status, path: "/protocols" });
  }
  const data = normalizePulseChainProtocols(res.body, {
    limit: options.limit,
    category: options.category,
  });
  return { ok: true, source: "defillama", advisory: true, data };
}

export interface EthereumChainTvlReport extends EthereumChainTvlSummary {
  /** Last few historical points. Empty when that read fails. Not a full chart. */
  daily: HistoricalTvlPoint[];
}

export async function getEthereumChainTvl(
  config: Pick<AppConfig, "httpTimeoutMs">,
  options: DefiLlamaFetchOptions = {},
): Promise<DefiLlamaResult<EthereumChainTvlReport>> {
  const [chains, history] = await Promise.all([
    defillamaGetJson(buildDefiLlamaChainsUrl(), config, options),
    defillamaGetJson(buildDefiLlamaHistoricalChainTvlUrl(), config, options),
  ]);
  if (!chains.ok) {
    return softFail(chains.reason, { status: chains.status, path: "/v2/chains" });
  }
  const snapshot = normalizeEthereumChainTvl(chains.body);
  if (!snapshot) {
    return softFail("Ethereum row not found in DefiLlama /v2/chains", {
      path: "/v2/chains",
    });
  }
  const daily = history.ok
    ? normalizeHistoricalChainTvl(history.body, ETHEREUM_MARKET_TVL_DAYS)
    : [];
  return {
    ok: true,
    source: "defillama",
    advisory: true,
    data: {
      ...snapshot,
      daily,
      note: history.ok
        ? `${ETHEREUM_CHAIN_TVL_NOTE} daily is at most the last ${ETHEREUM_MARKET_TVL_DAYS} points. It is not the full chart.`
        : `${ETHEREUM_CHAIN_TVL_NOTE} The historical read failed, so daily is empty and the snapshot was kept.`,
    },
  };
}

export async function getEthereumProtocols(
  config: Pick<AppConfig, "httpTimeoutMs">,
  options: {
    limit?: number;
    category?: string;
    fetchImpl?: DexFetch;
    timeoutMs?: number;
  } = {},
): Promise<DefiLlamaResult<EthereumProtocolsPayload>> {
  const url = buildDefiLlamaProtocolsUrl();
  const res = await defillamaGetJson(url, config, options);
  if (!res.ok) {
    return softFail(res.reason, { status: res.status, path: "/protocols" });
  }
  const data = normalizeEthereumProtocols(res.body, {
    limit: options.limit,
    category: options.category,
  });
  return { ok: true, source: "defillama", advisory: true, data };
}

/** Exact name match. "Ethereum" does not select EthereumClassic or EthereumPoW. */
export function findNamedChainRow(
  body: unknown,
  name: string,
): Record<string, unknown> | null {
  if (!Array.isArray(body)) return null;
  for (const item of body) {
    const rec = asRecord(item);
    if (rec && rec.name === name) return rec;
  }
  return null;
}

export interface HistoricalTvlPoint {
  date: string;
  timestamp: number;
  tvl_usd: number;
}

/** Keep the last `limit` points that have both a unix date and a finite TVL. */
export function normalizeHistoricalChainTvl(
  body: unknown,
  limit: number,
): HistoricalTvlPoint[] {
  if (!Array.isArray(body)) return [];
  const rows: HistoricalTvlPoint[] = [];
  for (const item of body) {
    const rec = asRecord(item);
    if (!rec) continue;
    const timestamp = numOrNull(rec.date);
    const tvl = numOrNull(rec.tvl);
    if (timestamp == null || tvl == null) continue;
    rows.push({
      date: new Date(timestamp * 1000).toISOString().slice(0, 10),
      timestamp,
      tvl_usd: tvl,
    });
  }
  const cap = Math.min(Math.max(limit, 1), 90);
  return rows.slice(-cap);
}

export interface EthereumProtocolLeader {
  name: string;
  slug: string | null;
  category: string | null;
  /** That section's DefiLlama total24h. Not PulseX volume_24h. */
  total_24h: number;
  change_1d: number | null;
  /** Fees rows only. Omitted when revenue24h is missing. Not summed into the section total. */
  revenue_24h?: number;
}

export interface EthereumStablecoinLeader {
  name: string;
  symbol: string | null;
  id: string | null;
  circulating_usd: number;
  circulating_previous_day_usd: number | null;
}

export interface EthereumDefiLlamaDexSection {
  volume_24h: number | null;
  volume_previous_24h: number | null;
  volume_7d: number | null;
  change_1d: number | null;
  protocols: EthereumProtocolLeader[];
  source: "defillama";
  note: string;
}

export interface EthereumDefiLlamaFeesSection {
  fees_24h: number | null;
  fees_previous_24h: number | null;
  fees_7d: number | null;
  change_1d: number | null;
  /** Omitted when the overview has no finite revenue total. Not summed from protocol rows. */
  revenue_24h?: number;
  protocols: EthereumProtocolLeader[];
  source: "defillama";
  note: string;
}

export interface EthereumStablecoinChartPoint {
  date: string;
  timestamp: number;
  circulating_usd: number;
}

export interface EthereumStablecoinSection {
  circulating_usd: number | null;
  /** Null when the asset list was not read. An empty array was read and had no USD rows. */
  leaders: EthereumStablecoinLeader[] | null;
  /**
   * At most the last 8 chain-total USD points. Empty when the chart read failed.
   * Per-asset series are not copied.
   */
  daily: EthereumStablecoinChartPoint[];
  source: "defillama";
  note: string;
}

export interface EthereumDefiLlamaDerivativesSection {
  volume_24h: number | null;
  volume_previous_24h: number | null;
  volume_7d: number | null;
  change_1d: number | null;
  protocols: EthereumProtocolLeader[];
  source: "defillama";
  note: string;
}

export interface EthereumDefiLlamaOptionsSection {
  notional_24h: number | null;
  notional_previous_24h: number | null;
  notional_7d: number | null;
  change_1d: number | null;
  protocols: EthereumProtocolLeader[];
  source: "defillama";
  note: string;
}

export interface EthereumDefiLlamaBridgesSection {
  volume_24h: number | null;
  volume_previous_24h: number | null;
  volume_7d: number | null;
  change_1d: number | null;
  protocols: EthereumProtocolLeader[];
  source: "defillama";
  note: string;
}

export interface EthereumDefiLlamaAggregatorsSection {
  volume_24h: number | null;
  volume_previous_24h: number | null;
  volume_7d: number | null;
  change_1d: number | null;
  protocols: EthereumProtocolLeader[];
  source: "defillama";
  note: string;
}

export interface EthereumYieldLeader {
  project: string;
  symbol: string | null;
  pool: string | null;
  tvl_usd: number;
  apy: number;
  apy_base: number | null;
  apy_reward: number | null;
}

export interface EthereumYieldSection {
  pools: EthereumYieldLeader[];
  source: "defillama";
  note: string;
}

export interface EthereumMarketOverview {
  chain: "ethereum";
  chainId: 1;
  researchOnly: true;
  signing: false;
  tvl_usd: number | null;
  token_symbol: string | null;
  gecko_id: string | null;
  daily: HistoricalTvlPoint[];
  volume_24h: null;
  volume_change_24h: null;
  pls_price_usd: null;
  pair_count: null;
  tx_count: null;
  top_gainers: [];
  top_losers: [];
  defillama_dex: EthereumDefiLlamaDexSection | null;
  defillama_fees: EthereumDefiLlamaFeesSection | null;
  defillama_options: EthereumDefiLlamaOptionsSection | null;
  defillama_aggregators: EthereumDefiLlamaAggregatorsSection | null;
  defillama_bridges: EthereumDefiLlamaBridgesSection | null;
  defillama_derivatives: EthereumDefiLlamaDerivativesSection | null;
  defillama_yields: EthereumYieldSection | null;
  stablecoins: EthereumStablecoinSection | null;
  method: string;
  confidence: "medium" | "low";
  advisory: true;
  source: "defillama";
  error: string | null;
  note: string;
}

const ETHEREUM_MARKET_NOTE =
  "TVL is a DefiLlama estimate. PulseX volume, pair counts, PLS price, and gainers are not filled. Separate defillama_dex, defillama_fees, defillama_options, defillama_aggregators, defillama_bridges, defillama_derivatives, defillama_yields, and stablecoins sections are DefiLlama figures, not PulseX, and are not the volume_24h field. Protocol and yield lists are capped. Overview chart breakdowns are not copied. stablecoins.daily is at most the last 8 chain-total USD points.";

const PROTOCOL_LIST_NOTE =
  " protocols lists at most eight rows with a finite total24h. A missing total24h is omitted. Chart series are not copied.";

const DEFILLAMA_DEX_NOTE =
  "DefiLlama Ethereum DEX volume, not PulseX, and not the volume_24h field." +
  PROTOCOL_LIST_NOTE;

const DEFILLAMA_FEES_NOTE =
  "DefiLlama Ethereum fees, not a gas quote and not a transaction. " +
  "revenue_24h is included only when a finite figure is published. It is not summed from protocol rows." +
  PROTOCOL_LIST_NOTE;

const DEFILLAMA_STABLECOIN_NOTE =
  "USD-pegged circulating stablecoin supply on Ethereum from DefiLlama. Other currency pegs are not included. leaders is a capped list of USD-pegged assets with a finite Ethereum circulating figure. daily is at most the last 8 chain-total USD points. A missing point is omitted. A failed chart read leaves daily empty and keeps the snapshot. Per-asset chart series are not copied. leaders is null when that list was not read.";

const DEFILLAMA_DERIVATIVES_NOTE =
  "DefiLlama Ethereum derivatives volume. Not options notional, not PulseX, and not the volume_24h field." +
  PROTOCOL_LIST_NOTE;

const DEFILLAMA_OPTIONS_NOTE =
  "DefiLlama Ethereum options notional. Not PulseX, not DEX volume, and not the volume_24h field." +
  PROTOCOL_LIST_NOTE;

const DEFILLAMA_AGGREGATORS_NOTE =
  "DefiLlama Ethereum aggregator volume. Not PulseX and not the volume_24h field." +
  PROTOCOL_LIST_NOTE;

const DEFILLAMA_BRIDGES_NOTE =
  "DefiLlama Ethereum bridge volume. Not PulseX, not OmniBridge relay, and not the volume_24h field." +
  PROTOCOL_LIST_NOTE;

const DEFILLAMA_YIELDS_NOTE =
  "DefiLlama Ethereum yield pools. At most eight rows with a finite TVL and APY. A missing figure is omitted. This is not a deposit, not a quote, and not PulseX. The full yields list is not copied.";

const ETHEREUM_MARKET_METHOD =
  "DefiLlama /v2/chains Ethereum row, /v2/historicalChainTvl/Ethereum, overview/dexs/Ethereum, overview/fees/Ethereum, overview/options/Ethereum, overview/aggregators/Ethereum, overview/bridges/Ethereum, overview/derivatives/Ethereum, yields.llama.fi/pools, stablecoins.llama.fi/stablecoinchains, stablecoins.llama.fi/stablecoincharts/Ethereum, and stablecoins. Protocol and yield rows are capped. Overview chart breakdowns are not copied. stablecoins.daily is at most the last 8 chain-total USD points. PulseX volume, pair counts, PLS price, and gainers are not filled.";

/** Finite API numbers only. Missing and non-finite values are null. A real 0 stays 0. */
function finiteOverviewField(body: unknown, key: string): number | null {
  const rec = asRecord(body);
  if (!rec) return null;
  return numOrNull(rec[key]);
}

function leaderId(value: unknown): string | null {
  if (typeof value === "string" && value.length > 0) return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

/**
 * Capped protocol rows from an overview body. Rows without a name or a finite
 * total24h are omitted. Chart arrays and breakdown objects are not copied.
 */
export function selectEthereumProtocolLeaders(
  body: unknown,
  cap: number = ETHEREUM_PROTOCOL_LEADER_CAP,
  options: { revenue?: boolean } = {},
): EthereumProtocolLeader[] {
  const rec = asRecord(body);
  const rows = rec && Array.isArray(rec.protocols) ? rec.protocols : [];
  const leaders: EthereumProtocolLeader[] = [];
  for (const item of rows) {
    const row = asRecord(item);
    if (!row) continue;
    const total = numOrNull(row.total24h);
    const name = strOrNull(row.displayName) ?? strOrNull(row.name);
    if (total === null || !name) continue;
    const revenue = options.revenue ? numOrNull(row.revenue24h) : null;
    leaders.push({
      name,
      slug: strOrNull(row.slug),
      category: strOrNull(row.category),
      total_24h: total,
      change_1d: numOrNull(row.change_1d),
      ...(revenue !== null ? { revenue_24h: revenue } : {}),
    });
  }
  leaders.sort((a, b) => {
    if (b.total_24h !== a.total_24h) return b.total_24h - a.total_24h;
    return a.name.localeCompare(b.name);
  });
  const limit = Math.min(Math.max(cap, 1), ETHEREUM_PROTOCOL_LEADER_CAP);
  return leaders.slice(0, limit);
}

/**
 * USD-pegged assets with a finite Ethereum circulating figure.
 * Null when the body is not the stablecoin asset list.
 */
export function selectEthereumStablecoinLeaders(
  body: unknown,
  cap: number = ETHEREUM_PROTOCOL_LEADER_CAP,
): EthereumStablecoinLeader[] | null {
  const rec = asRecord(body);
  if (!rec || !Array.isArray(rec.peggedAssets)) return null;
  const leaders: EthereumStablecoinLeader[] = [];
  for (const item of rec.peggedAssets) {
    const row = asRecord(item);
    if (!row || row.pegType !== "peggedUSD") continue;
    const name = strOrNull(row.name);
    const chains = asRecord(row.chainCirculating);
    const ethereum = asRecord(chains?.Ethereum);
    const current = asRecord(ethereum?.current);
    const circulating = current ? numOrNull(current.peggedUSD) : null;
    if (!name || circulating === null) continue;
    const previous = asRecord(ethereum?.circulatingPrevDay);
    leaders.push({
      name,
      symbol: strOrNull(row.symbol),
      id: leaderId(row.id),
      circulating_usd: circulating,
      circulating_previous_day_usd: previous ? numOrNull(previous.peggedUSD) : null,
    });
  }
  leaders.sort((a, b) => {
    if (b.circulating_usd !== a.circulating_usd) {
      return b.circulating_usd - a.circulating_usd;
    }
    return a.name.localeCompare(b.name);
  });
  const limit = Math.min(Math.max(cap, 1), ETHEREUM_PROTOCOL_LEADER_CAP);
  return leaders.slice(0, limit);
}

/**
 * Ethereum yield pools with a finite TVL and APY.
 * Null when the body is not the yields pool list. The full list is not copied.
 */
export function selectEthereumYieldLeaders(
  body: unknown,
  cap: number = ETHEREUM_PROTOCOL_LEADER_CAP,
): EthereumYieldLeader[] | null {
  const rec = asRecord(body);
  if (!rec || !Array.isArray(rec.data)) return null;
  const leaders: EthereumYieldLeader[] = [];
  for (const item of rec.data) {
    const row = asRecord(item);
    if (!row || row.chain !== DEFILLAMA_ETHEREUM_CHAIN) continue;
    const project = strOrNull(row.project);
    const tvl = numOrNull(row.tvlUsd);
    const apy = numOrNull(row.apy);
    if (!project || tvl === null || apy === null) continue;
    leaders.push({
      project,
      symbol: strOrNull(row.symbol),
      pool: strOrNull(row.pool),
      tvl_usd: tvl,
      apy,
      apy_base: numOrNull(row.apyBase),
      apy_reward: numOrNull(row.apyReward),
    });
  }
  leaders.sort((a, b) => {
    if (b.tvl_usd !== a.tvl_usd) return b.tvl_usd - a.tvl_usd;
    const project = a.project.localeCompare(b.project);
    if (project !== 0) return project;
    return (a.symbol ?? "").localeCompare(b.symbol ?? "");
  });
  const limit = Math.min(Math.max(cap, 1), ETHEREUM_PROTOCOL_LEADER_CAP);
  return leaders.slice(0, limit);
}

function normalizeEthereumYields(body: unknown): EthereumYieldSection | null {
  const pools = selectEthereumYieldLeaders(body);
  if (!pools) return null;
  return {
    pools,
    source: "defillama",
    note: DEFILLAMA_YIELDS_NOTE,
  };
}

function normalizeEthereumDexSection(body: unknown): EthereumDefiLlamaDexSection {
  return {
    volume_24h: finiteOverviewField(body, "total24h"),
    volume_previous_24h: finiteOverviewField(body, "total48hto24h"),
    volume_7d: finiteOverviewField(body, "total7d"),
    change_1d: finiteOverviewField(body, "change_1d"),
    protocols: selectEthereumProtocolLeaders(body),
    source: "defillama",
    note: DEFILLAMA_DEX_NOTE,
  };
}

function publishedRevenueTotal(body: unknown): number | null {
  const named = finiteOverviewField(body, "totalRevenue24h");
  if (named !== null) return named;
  return finiteOverviewField(body, "revenue24h");
}

function normalizeEthereumFeesSection(
  body: unknown,
): EthereumDefiLlamaFeesSection {
  const revenue = publishedRevenueTotal(body);
  return {
    fees_24h: finiteOverviewField(body, "total24h"),
    fees_previous_24h: finiteOverviewField(body, "total48hto24h"),
    fees_7d: finiteOverviewField(body, "total7d"),
    change_1d: finiteOverviewField(body, "change_1d"),
    ...(revenue !== null ? { revenue_24h: revenue } : {}),
    protocols: selectEthereumProtocolLeaders(body, ETHEREUM_PROTOCOL_LEADER_CAP, {
      revenue: true,
    }),
    source: "defillama",
    note: DEFILLAMA_FEES_NOTE,
  };
}

function normalizeEthereumOptionsSection(
  body: unknown,
): EthereumDefiLlamaOptionsSection {
  return {
    notional_24h: finiteOverviewField(body, "total24h"),
    notional_previous_24h: finiteOverviewField(body, "total48hto24h"),
    notional_7d: finiteOverviewField(body, "total7d"),
    change_1d: finiteOverviewField(body, "change_1d"),
    protocols: selectEthereumProtocolLeaders(body),
    source: "defillama",
    note: DEFILLAMA_OPTIONS_NOTE,
  };
}

function normalizeEthereumBridgesSection(
  body: unknown,
): EthereumDefiLlamaBridgesSection {
  return {
    volume_24h: finiteOverviewField(body, "total24h"),
    volume_previous_24h: finiteOverviewField(body, "total48hto24h"),
    volume_7d: finiteOverviewField(body, "total7d"),
    change_1d: finiteOverviewField(body, "change_1d"),
    protocols: selectEthereumProtocolLeaders(body),
    source: "defillama",
    note: DEFILLAMA_BRIDGES_NOTE,
  };
}

function normalizeEthereumAggregatorsSection(
  body: unknown,
): EthereumDefiLlamaAggregatorsSection {
  return {
    volume_24h: finiteOverviewField(body, "total24h"),
    volume_previous_24h: finiteOverviewField(body, "total48hto24h"),
    volume_7d: finiteOverviewField(body, "total7d"),
    change_1d: finiteOverviewField(body, "change_1d"),
    protocols: selectEthereumProtocolLeaders(body),
    source: "defillama",
    note: DEFILLAMA_AGGREGATORS_NOTE,
  };
}

/** USD peg only. Other pegged* keys are not summed. */
function normalizeEthereumStablecoins(
  body: unknown,
  leaders: EthereumStablecoinLeader[] | null,
  daily: EthereumStablecoinChartPoint[],
): EthereumStablecoinSection {
  const row = findNamedChainRow(body, DEFILLAMA_ETHEREUM_CHAIN);
  const totals = row ? asRecord(row.totalCirculatingUSD) : null;
  return {
    circulating_usd: totals ? numOrNull(totals.peggedUSD) : null,
    leaders,
    daily,
    source: "defillama",
    note: DEFILLAMA_STABLECOIN_NOTE,
  };
}

/**
 * Last chain-total USD points. A point without a unix date or a finite
 * peggedUSD figure is omitted. Other pegs are not copied. Not a price series.
 */
export function normalizeEthereumStablecoinChart(
  body: unknown,
  limit: number = ETHEREUM_MARKET_TVL_DAYS,
): EthereumStablecoinChartPoint[] {
  if (!Array.isArray(body)) return [];
  const points: EthereumStablecoinChartPoint[] = [];
  for (const item of body) {
    const row = asRecord(item);
    if (!row) continue;
    const timestamp = numOrNull(row.date);
    const totals = asRecord(row.totalCirculatingUSD) ?? asRecord(row.totalCirculating);
    const circulating = totals ? numOrNull(totals.peggedUSD) : null;
    if (timestamp === null || circulating === null) continue;
    points.push({
      date: new Date(timestamp * 1000).toISOString().slice(0, 10),
      timestamp,
      circulating_usd: circulating,
    });
  }
  const cap = Math.min(Math.max(limit, 1), ETHEREUM_MARKET_TVL_DAYS);
  return points.slice(-cap);
}

function normalizeEthereumDerivativesSection(
  body: unknown,
): EthereumDefiLlamaDerivativesSection {
  return {
    volume_24h: finiteOverviewField(body, "total24h"),
    volume_previous_24h: finiteOverviewField(body, "total48hto24h"),
    volume_7d: finiteOverviewField(body, "total7d"),
    change_1d: finiteOverviewField(body, "change_1d"),
    protocols: selectEthereumProtocolLeaders(body),
    source: "defillama",
    note: DEFILLAMA_DERIVATIVES_NOTE,
  };
}

/**
 * Ethereum chain TVL from the public DefiLlama API, plus separate DEX,
 * fees, options, aggregator, derivatives, and USD-stablecoin sections.
 * Protocol rows are capped. A failed section stays null and does not clear
 * TVL. The stablecoin chart is the last 8 chain-total USD points. PulseX
 * volume and gainers are not invented.
 */
export async function getEthereumMarketOverview(
  config: Pick<AppConfig, "httpTimeoutMs">,
  options: DefiLlamaFetchOptions = {},
): Promise<EthereumMarketOverview> {
  const [chains, history, dex, fees, optionRows, aggregators, bridges, derivatives, yields, stables, stableAssets, stableChart] =
    await Promise.all([
      defillamaGetJson(buildDefiLlamaChainsUrl(), config, options),
      defillamaGetJson(buildDefiLlamaHistoricalChainTvlUrl(), config, options),
      defillamaGetJson(buildDefiLlamaDexOverviewUrl(), config, options),
      defillamaGetJson(buildDefiLlamaFeesOverviewUrl(), config, options),
      defillamaGetJson(buildDefiLlamaOptionsOverviewUrl(), config, options),
      defillamaGetJson(buildDefiLlamaAggregatorsOverviewUrl(), config, options),
      defillamaGetJson(buildDefiLlamaBridgesOverviewUrl(), config, options),
      defillamaGetJson(buildDefiLlamaDerivativesOverviewUrl(), config, options),
      defillamaGetJson(buildDefiLlamaYieldsUrl(), config, options),
      defillamaGetJson(buildDefiLlamaStablecoinChainsUrl(), config, options),
      defillamaGetJson(buildDefiLlamaStablecoinsUrl(), config, options),
      defillamaGetJson(buildDefiLlamaStablecoinChartUrl(), config, options),
    ]);
  const row = chains.ok
    ? findNamedChainRow(chains.body, DEFILLAMA_ETHEREUM_CHAIN)
    : null;
  const daily = history.ok
    ? normalizeHistoricalChainTvl(history.body, ETHEREUM_MARKET_TVL_DAYS)
    : [];
  const errors: string[] = [];
  if (!chains.ok) errors.push(chains.reason);
  else if (!row) errors.push("Ethereum row not found in DefiLlama /v2/chains");
  if (!history.ok) errors.push(history.reason);
  return {
    chain: "ethereum",
    chainId: 1,
    researchOnly: true,
    signing: false,
    tvl_usd: row ? numOrNull(row.tvl) : null,
    token_symbol: row ? strOrNull(row.tokenSymbol) : null,
    gecko_id: row ? strOrNull(row.gecko_id) : null,
    daily,
    volume_24h: null,
    volume_change_24h: null,
    pls_price_usd: null,
    pair_count: null,
    tx_count: null,
    top_gainers: [],
    top_losers: [],
    defillama_dex: dex.ok ? normalizeEthereumDexSection(dex.body) : null,
    defillama_fees: fees.ok ? normalizeEthereumFeesSection(fees.body) : null,
    defillama_options: optionRows.ok
      ? normalizeEthereumOptionsSection(optionRows.body)
      : null,
    defillama_aggregators: aggregators.ok
      ? normalizeEthereumAggregatorsSection(aggregators.body)
      : null,
    defillama_bridges: bridges.ok ? normalizeEthereumBridgesSection(bridges.body) : null,
    defillama_derivatives: derivatives.ok
      ? normalizeEthereumDerivativesSection(derivatives.body)
      : null,
    defillama_yields: yields.ok ? normalizeEthereumYields(yields.body) : null,
    stablecoins: stables.ok
      ? normalizeEthereumStablecoins(
          stables.body,
          stableAssets.ok ? selectEthereumStablecoinLeaders(stableAssets.body) : null,
          stableChart.ok
            ? normalizeEthereumStablecoinChart(stableChart.body)
            : [],
        )
      : null,
    method: ETHEREUM_MARKET_METHOD,
    confidence: row && daily.length > 0 ? "medium" : "low",
    advisory: true,
    source: "defillama",
    error: errors.length > 0 ? errors.join("; ") : null,
    note: ETHEREUM_MARKET_NOTE,
  };
}

export interface EthereumTokenPricePoint {
  date: string;
  timestamp: number;
  price_usd: number;
  volume: null;
}

export interface EthereumTokenHistory {
  chain: "ethereum";
  chainId: 1;
  researchOnly: true;
  signing: false;
  address: string;
  requestedDays: number;
  days: number;
  found: boolean;
  symbol: string | null;
  decimals: number | null;
  upstream_confidence: number | null;
  history: EthereumTokenPricePoint[];
  method: string;
  confidence: "medium" | "low";
  source: "defillama";
  error: string | null;
  note: string;
}

/** Pull the ethereum:address coin. A missing coin is not a zero-price series. */
export function normalizeEthereumCoinChart(
  body: unknown,
  address: string,
  limit: number,
): {
  days: number;
  found: boolean;
  symbol: string | null;
  decimals: number | null;
  upstream_confidence: number | null;
  history: EthereumTokenPricePoint[];
} | null {
  const root = asRecord(body);
  const coins = asRecord(root?.coins);
  if (!coins) return null;
  const wanted = `ethereum:${address.toLowerCase()}`;
  const key = Object.keys(coins).find((item) => item.toLowerCase() === wanted);
  const coin = key ? asRecord(coins[key]) : null;
  if (!coin) return null;
  const prices = Array.isArray(coin.prices) ? coin.prices : [];
  const history: EthereumTokenPricePoint[] = [];
  for (const point of prices) {
    const row = asRecord(point);
    if (!row) continue;
    const timestamp = numOrNull(row.timestamp);
    const price = numOrNull(row.price);
    if (timestamp == null || price == null) continue;
    history.push({
      date: new Date(timestamp * 1000).toISOString().slice(0, 10),
      timestamp,
      price_usd: price,
      volume: null,
    });
  }
  const cap = Math.min(Math.max(limit, 1), 90);
  const sliced = history.slice(-cap);
  return {
    days: sliced.length,
    found: sliced.length > 0,
    symbol: strOrNull(coin.symbol),
    decimals: numOrNull(coin.decimals),
    upstream_confidence: numOrNull(coin.confidence),
    history: sliced,
  };
}

const ETHEREUM_HISTORY_NOTE =
  "Daily DefiLlama price points for the Ethereum contract. Open, high, low, and volume are not in this source and are not invented. This is not a PulseX candle.";

/**
 * Public daily prices for an Ethereum token. An unlisted contract returns an
 * empty history instead of a made-up close.
 */
export async function getEthereumTokenHistory(
  config: Pick<AppConfig, "httpTimeoutMs">,
  address: string,
  days: number,
  options: DefiLlamaFetchOptions & { now?: number } = {},
): Promise<EthereumTokenHistory> {
  const requestedDays = Math.min(Math.max(Math.trunc(days) || 1, 1), 90);
  const now = options.now ?? Math.floor(Date.now() / 1000);
  const start = now - requestedDays * 86_400;
  const url = buildDefiLlamaCoinChartUrl(address, requestedDays, start);
  const res = await defillamaGetJson(url, config, options);
  const base = {
    chain: "ethereum" as const,
    chainId: 1 as const,
    researchOnly: true as const,
    signing: false as const,
    address: address.toLowerCase(),
    requestedDays,
    method: "DefiLlama coins.llama.fi daily price points",
    source: "defillama" as const,
    note: ETHEREUM_HISTORY_NOTE,
  };
  if (!res.ok) {
    return {
      ...base,
      days: 0,
      found: false,
      symbol: null,
      decimals: null,
      upstream_confidence: null,
      history: [],
      confidence: "low",
      error: res.reason,
    };
  }
  const parsed = normalizeEthereumCoinChart(res.body, address, requestedDays);
  if (!parsed || !parsed.found) {
    return {
      ...base,
      days: 0,
      found: false,
      symbol: parsed?.symbol ?? null,
      decimals: parsed?.decimals ?? null,
      upstream_confidence: parsed?.upstream_confidence ?? null,
      history: [],
      confidence: "low",
      error: "DefiLlama published no daily prices for this Ethereum contract.",
    };
  }
  return {
    ...base,
    ...parsed,
    confidence: "medium",
    error: null,
  };
}
