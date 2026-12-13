import { explorerUiHost } from "../constants.js";
import type { AppConfig } from "../types.js";
import { ExplorerError, TimeoutError } from "../utils/errors.js";
import { httpFetch, isAbortError } from "../utils/httpFetch.js";
import { assertAddress } from "../utils/safety.js";

export interface ExplorerResponse<T = unknown> {
  status: string;
  message: string;
  result: T;
}

export interface ExplorerGetOptions {
  timeoutMs?: number;
  /** BlockScout/Etherscan base. Unset uses `config.explorerApi` (PulseChain). */
  explorerApi?: string;
  /** Optional `apikey` query value. Never copied into error text. */
  apiKey?: string;
  /** Env var named when this base fails. Default `PULSECHAIN_EXPLORER_API`. */
  explorerEnvVar?: string;
}

function redactExplorerUrl(url: string): string {
  return url.replace(/([?&]api[_-]?key=)[^&]*/gi, "$1[REDACTED]");
}

/**
 * Build a fully qualified explorer API URL (exported for unit tests).
 */
export function buildExplorerUrl(
  baseApi: string,
  params: Record<string, string | number | undefined | null>,
): string {
  const url = new URL(baseApi);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

function explorerFailure(
  base: string,
  message: string,
  status?: number,
  explorerEnvVar = "PULSECHAIN_EXPLORER_API",
): ExplorerError {
  const ethereum = explorerEnvVar === "ETHEREUM_EXPLORER_API";
  const transient =
    ethereum &&
    /timeout|timed out|fetch failed|network|econn|enotfound|429|502|503|504/i.test(
      message,
    );
  const lead = !ethereum
    ? ""
    : status === 401 || status === 403
      ? "Ethereum explorer rejected the request (ETHEREUM_EXPLORER_API_KEY may be required; the default Blockscout host does not). "
      : transient
        ? "Ethereum explorer transient failure. "
        : "Ethereum explorer request failed. ";
  const extra =
    ethereum &&
    (status === 401 || status === 403) &&
    !lead.includes("ETHEREUM_EXPLORER_API_KEY")
      ? " This host may require ETHEREUM_EXPLORER_API_KEY."
      : "";
  return new ExplorerError(
    `${lead}${message}${extra}`,
    status,
    base,
    explorerEnvVar,
  );
}

/**
 * BlockScout REST client. Requests use `config.explorerApi`
 * (`PULSECHAIN_EXPLORER_API`; mainnet default is `DEFAULT_EXPLORER_API`).
 * Compatible with Etherscan-style module/action query API.
 * Docs: https://api.scan.pulsechain.com/api-docs
 */
export async function explorerGet<T = unknown>(
  config: AppConfig,
  params: Record<string, string | number | undefined | null>,
  options: ExplorerGetOptions = {},
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? config.httpTimeoutMs;
  const base = options.explorerApi ?? config.explorerApi;
  const envVar = options.explorerEnvVar ?? "PULSECHAIN_EXPLORER_API";
  const query: Record<string, string | number | undefined | null> = { ...params };
  if (
    options.apiKey &&
    query.apikey === undefined &&
    query.apiKey === undefined
  ) {
    query.apikey = options.apiKey;
  }
  const url = buildExplorerUrl(base, query);
  const fail = (message: string, status?: number) =>
    explorerFailure(base, message, status, envVar);

  try {
    const res = await httpFetch(
      url,
      { headers: { accept: "application/json" } },
      { timeoutMs, retry429: "get" },
    );

    if (!res.ok) {
      throw fail(
        `HTTP ${res.status} for ${redactExplorerUrl(url)}`,
        res.status,
      );
    }

    let body: ExplorerResponse<T>;
    try {
      body = (await res.json()) as ExplorerResponse<T>;
    } catch {
      throw fail("Invalid JSON response from explorer API");
    }

    // BlockScout / Etherscan style: status "0" indicates error, with some soft cases
    if (body.status === "0") {
      const msg = (body.message || "").toLowerCase();
      const soft =
        msg.includes("no transactions found") ||
        msg.includes("no token transfers found") ||
        msg.includes("no records found") ||
        msg.includes("not found");
      if (soft) {
        // Return empty-ish result rather than throwing
        return (Array.isArray(body.result) ? body.result : []) as T;
      }
      throw fail(body.message || "Explorer API error");
    }

    return body.result;
  } catch (err) {
    if (err instanceof ExplorerError) throw err;
    if (err instanceof TimeoutError) throw err;
    if (isAbortError(err)) {
      throw new TimeoutError("explorer API", timeoutMs);
    }
    throw fail(err instanceof Error ? err.message : "Explorer request failed");
  }
}

// ---------------------------------------------------------------------------
// Account
// ---------------------------------------------------------------------------

export async function getAccountTxList(
  config: AppConfig,
  address: string,
  page = 1,
  offset = 10,
  sort: "asc" | "desc" = "desc",
  read?: ExplorerGetOptions,
): Promise<unknown> {
  const addr = assertAddress(address);
  return explorerGet(
    config,
    {
      module: "account",
      action: "txlist",
      address: addr,
      startblock: "0",
      endblock: "99999999",
      page,
      offset,
      sort,
    },
    read,
  );
}

export async function getAccountTokenTransfers(
  config: AppConfig,
  address: string,
  options: {
    contractAddress?: string;
    page?: number;
    offset?: number;
  } & ExplorerGetOptions = {},
): Promise<unknown> {
  const addr = assertAddress(address);
  return explorerGet(
    config,
    {
      module: "account",
      action: "tokentx",
      address: addr,
      contractaddress: options.contractAddress
        ? assertAddress(options.contractAddress)
        : undefined,
      page: options.page ?? 1,
      offset: options.offset ?? 10,
      sort: "desc",
    },
    options,
  );
}

export async function getAccountInternalTxs(
  config: AppConfig,
  address: string,
  page = 1,
  offset = 10,
  sort: "asc" | "desc" = "desc",
  read?: ExplorerGetOptions,
): Promise<unknown> {
  const addr = assertAddress(address);
  return explorerGet(config, {
    module: "account",
    action: "txlistinternal",
    address: addr,
    startblock: "0",
    endblock: "99999999",
    page,
    offset,
    sort,
  }, read);
}

/**
 * BlockScout tokenlist for an address (ERC-20 balances known to explorer).
 * module=account&action=tokenlist
 */
export async function getAccountTokenList(
  config: AppConfig,
  address: string,
  read?: ExplorerGetOptions,
): Promise<unknown> {
  const addr = assertAddress(address);
  return explorerGet(config, {
    module: "account",
    action: "tokenlist",
    address: addr,
  }, read);
}

// ---------------------------------------------------------------------------
// Token
// ---------------------------------------------------------------------------

export async function getTokenInfo(
  config: AppConfig,
  contractAddress: string,
  read?: ExplorerGetOptions,
): Promise<unknown> {
  const addr = assertAddress(contractAddress);
  return explorerGet(
    config,
    {
      module: "token",
      action: "getToken",
      contractaddress: addr,
    },
    read,
  );
}

// ---------------------------------------------------------------------------
// Contract creation (Etherscan-compatible)
// ---------------------------------------------------------------------------

/**
 * Contract creator + creation tx (BlockScout/Etherscan-compatible).
 * module=contract&action=getcontractcreation
 */
export async function getContractCreation(
  config: AppConfig,
  contractAddresses: string | string[],
  read?: ExplorerGetOptions,
): Promise<unknown> {
  const list = (
    Array.isArray(contractAddresses) ? contractAddresses : [contractAddresses]
  )
    .map((a) => assertAddress(a))
    .join(",");
  return explorerGet(config, {
    module: "contract",
    action: "getcontractcreation",
    contractaddresses: list,
  }, read);
}

/**
 * Paginated token holders via Etherscan-compatible module API.
 * Prefer getTokenHolders (BlockScout v2) when available; this is a fallback.
 * Result items typically: { address, value }.
 */
export async function getTokenHoldersModule(
  config: AppConfig,
  contractAddress: string,
  page = 1,
  offset = 50,
  read?: ExplorerGetOptions,
): Promise<unknown> {
  const addr = assertAddress(contractAddress);
  return explorerGet(config, {
    module: "token",
    action: "getTokenHolders",
    contractaddress: addr,
    page,
    offset,
  }, read);
}

export async function getTokenSupply(
  config: AppConfig,
  contractAddress: string,
  read?: ExplorerGetOptions,
): Promise<unknown> {
  const addr = assertAddress(contractAddress);
  return explorerGet(config, {
    module: "stats",
    action: "tokensupply",
    contractaddress: addr,
  }, read);
}

// ---------------------------------------------------------------------------
// Logs
// ---------------------------------------------------------------------------

export interface ExplorerLogWindow {
  fromBlock: number | string;
  toBlock: number | string;
  offset: number;
  page: number;
}

export const DEFAULT_GETLOGS_OFFSET = 100;
export const DEFAULT_GETLOGS_PAGE = 1;
export const EXPLORER_LOGS_NOT_FULL_HISTORY =
  "This getLogs page is a capped explorer window, not full history.";

/**
 * Machine-readable truncation for explorer getLogs pages.
 * `truncated` is true when the raw result is an array whose length hits offset.
 */
export function explorerLogsWindow(
  logs: unknown,
  options: {
    fromBlock?: number | string;
    toBlock?: number | string;
    page?: number;
    offset?: number;
  } = {},
): { truncated: boolean; window: ExplorerLogWindow } {
  const offset = options.offset ?? DEFAULT_GETLOGS_OFFSET;
  const page = options.page ?? DEFAULT_GETLOGS_PAGE;
  const fromBlock = options.fromBlock ?? 0;
  const toBlock = options.toBlock ?? "latest";
  return {
    truncated: Array.isArray(logs) && logs.length >= offset,
    window: { fromBlock, toBlock, offset, page },
  };
}

export async function getLogs(
  config: AppConfig,
  options: {
    address?: string;
    fromBlock?: number | string;
    toBlock?: number | string;
    topic0?: string;
    topic1?: string;
    topic0_1_opr?: "and" | "or";
    page?: number;
    offset?: number;
  },
): Promise<unknown> {
  return explorerGet(config, {
    module: "logs",
    action: "getLogs",
    address: options.address ? assertAddress(options.address) : undefined,
    fromBlock: options.fromBlock ?? 0,
    toBlock: options.toBlock ?? "latest",
    topic0: options.topic0,
    topic1: options.topic1,
    topic0_1_opr: options.topic0_1_opr,
    page: options.page ?? DEFAULT_GETLOGS_PAGE,
    offset: options.offset ?? DEFAULT_GETLOGS_OFFSET,
  });
}

// ---------------------------------------------------------------------------
// Contract (Etherscan-compatible)
// ---------------------------------------------------------------------------

export interface ContractSourceResult {
  SourceCode?: string;
  ABI?: string;
  ContractName?: string;
  CompilerVersion?: string;
  OptimizationUsed?: string;
  Runs?: string;
  ConstructorArguments?: string;
  EVMVersion?: string;
  Library?: string;
  LicenseType?: string;
  Proxy?: string;
  Implementation?: string;
  SwarmSource?: string;
  Address?: string;
}

export async function getContractSourceCode(
  config: AppConfig,
  address: string,
  read?: ExplorerGetOptions,
): Promise<ContractSourceResult[]> {
  const addr = assertAddress(address);
  const result = await explorerGet<ContractSourceResult[] | ContractSourceResult>(
    config,
    {
      module: "contract",
      action: "getsourcecode",
      address: addr,
    },
    read,
  );
  if (Array.isArray(result)) return result;
  if (result && typeof result === "object") return [result];
  return [];
}

export async function getContractAbi(
  config: AppConfig,
  address: string,
  read?: ExplorerGetOptions,
): Promise<string> {
  const addr = assertAddress(address);
  const result = await explorerGet<string>(config, {
    module: "contract",
    action: "getabi",
    address: addr,
  }, read);
  return typeof result === "string" ? result : JSON.stringify(result ?? "");
}

// ---------------------------------------------------------------------------
// BlockScout REST v2 (holders, richer token metadata)
// v2 root is derived from config.explorerApi (…/api → …/api/v2).
// ---------------------------------------------------------------------------

function explorerV2Base(api: string): string {
  // API base is typically .../api — strip trailing /api for the v2 root
  const trimmed = api.replace(/\/+$/, "");
  if (trimmed.endsWith("/api")) {
    return trimmed.slice(0, -4);
  }
  return trimmed;
}

export async function explorerV2Get<T = unknown>(
  config: AppConfig,
  path: string,
  query: Record<string, string | number | undefined | null> = {},
  options: ExplorerGetOptions = {},
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? config.httpTimeoutMs;
  const api = options.explorerApi ?? config.explorerApi;
  const envVar = options.explorerEnvVar ?? "PULSECHAIN_EXPLORER_API";
  const base = explorerV2Base(api);
  const url = new URL(`${base}/api/v2${path.startsWith("/") ? path : `/${path}`}`);
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    url.searchParams.set(key, String(value));
  }
  if (options.apiKey && !url.searchParams.has("apikey")) {
    url.searchParams.set("apikey", options.apiKey);
  }

  try {
    const res = await httpFetch(
      url.toString(),
      { headers: { accept: "application/json" } },
      { timeoutMs, retry429: "get" },
    );
    if (!res.ok) {
      throw explorerFailure(
        api,
        `HTTP ${res.status} for BlockScout v2 ${path}`,
        res.status,
        envVar,
      );
    }
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof ExplorerError) throw err;
    if (err instanceof TimeoutError) throw err;
    if (isAbortError(err)) {
      throw new TimeoutError("explorer API v2", timeoutMs);
    }
    throw explorerFailure(
      api,
      err instanceof Error ? err.message : "Explorer v2 request failed",
      undefined,
      envVar,
    );
  }
}

export interface TokenHolderItem {
  address: {
    hash: string;
    is_contract?: boolean;
    name?: string | null;
    is_verified?: boolean | null;
  };
  value: string;
  token?: {
    address?: string;
    decimals?: string;
    holders?: string;
    name?: string;
    symbol?: string;
    total_supply?: string;
  };
}

export async function getTokenHolders(
  config: AppConfig,
  contractAddress: string,
  options: { limit?: number } & ExplorerGetOptions = {},
): Promise<{
  items: TokenHolderItem[];
  next_page_params?: unknown;
}> {
  const addr = assertAddress(contractAddress);
  // BlockScout v2 returns ~50 by default; items_count is soft
  return explorerV2Get(
    config,
    `/tokens/${addr}/holders`,
    { items_count: options.limit ?? 50 },
    options,
  );
}

export async function getTokenCounters(
  config: AppConfig,
  contractAddress: string,
  read?: ExplorerGetOptions,
): Promise<{ transfers_count?: string | number | null }> {
  const addr = assertAddress(contractAddress);
  return explorerV2Get(config, `/tokens/${addr}/counters`, {}, read);
}

export async function getTokenInfoV2(
  config: AppConfig,
  contractAddress: string,
  read?: ExplorerGetOptions,
): Promise<{
  address: string;
  name?: string;
  symbol?: string;
  decimals?: string;
  total_supply?: string;
  holders?: string;
  type?: string;
  circulating_market_cap?: string | null;
  exchange_rate?: string | null;
  icon_url?: string | null;
}> {
  const addr = assertAddress(contractAddress);
  return explorerV2Get(config, `/tokens/${addr}`, {}, read);
}

// ---------------------------------------------------------------------------
// Soft-fail enriched helpers (agent-friendly; never throw for tool handlers)
// ---------------------------------------------------------------------------

export interface ExplorerSoftFail {
  ok: false;
  source: "blockscout";
  reason: string;
  status?: number;
  path?: string;
  warnings?: string[];
}

export interface ExplorerSoftSuccess<T> {
  ok: true;
  source: "blockscout";
  data: T;
  partial?: boolean;
  warnings?: string[];
}

export type ExplorerSoftResult<T> = ExplorerSoftSuccess<T> | ExplorerSoftFail;

function explorerSoftFail(
  reason: string,
  extra: Partial<ExplorerSoftFail> = {},
): ExplorerSoftFail {
  return { ok: false, source: "blockscout", reason, ...extra };
}

function errMsg(err: unknown): string {
  if (err instanceof ExplorerError) {
    return err.status != null
      ? `${err.message} (HTTP ${err.status})`
      : err.message;
  }
  if (err instanceof TimeoutError) return err.message;
  if (err instanceof Error) return err.message;
  return "Explorer request failed";
}

export interface TokenOverviewHolder {
  address: string;
  value: string;
  /** Present only when holderLabels is requested. */
  is_contract?: boolean | null;
  name?: string | null;
  is_verified?: boolean | null;
}

export interface TokenOverviewData {
  contractAddress: string;
  name?: string | null;
  symbol?: string | null;
  decimals?: string | null;
  totalSupply?: string | null;
  holdersCount?: string | number | null;
  type?: string | null;
  exchangeRate?: string | null;
  circulatingMarketCap?: string | null;
  /** Top holders sample when available (address + value). */
  topHolders: TokenOverviewHolder[];
  /** Present only when includeCounters is requested. Null when the counters read fails. */
  transfers_count?: string | null;
  sourcesUsed: string[];
  note: string;
}

function holderLabelFields(address: TokenHolderItem["address"] | undefined): {
  is_contract: boolean | null;
  name: string | null;
  is_verified: boolean | null;
} {
  const name = address?.name;
  return {
    is_contract: typeof address?.is_contract === "boolean" ? address.is_contract : null,
    name: typeof name === "string" && name.trim() !== "" ? name : null,
    is_verified: typeof address?.is_verified === "boolean" ? address.is_verified : null,
  };
}

/**
 * Richer token overview: v1 getToken and/or v2 metadata + holders sample.
 * Fail-soft; partial success when only one path works.
 */
export async function getTokenOverviewSoft(
  config: AppConfig,
  contractAddress: string,
  options: {
    holderLimit?: number;
    /** Ethereum overview only. PulseChain callers omit this. */
    holderLabels?: boolean;
    /** Ethereum overview only. PulseChain callers omit this. */
    includeCounters?: boolean;
  } & ExplorerGetOptions = {},
): Promise<ExplorerSoftResult<TokenOverviewData>> {
  const addr = assertAddress(contractAddress);
  const warnings: string[] = [];
  const sourcesUsed: string[] = [];
  let name: string | null = null;
  let symbol: string | null = null;
  let decimals: string | null = null;
  let totalSupply: string | null = null;
  let holdersCount: string | number | null = null;
  let type: string | null = null;
  let exchangeRate: string | null = null;
  let circulatingMarketCap: string | null = null;
  const topHolders: TokenOverviewHolder[] = [];
  const withLabels = options.holderLabels === true;

  try {
    const info = await getTokenInfo(config, addr, options);
    if (info && typeof info === "object") {
      const rec = info as Record<string, unknown>;
      name = typeof rec.name === "string" ? rec.name : name;
      symbol = typeof rec.symbol === "string" ? rec.symbol : symbol;
      decimals =
        rec.decimals != null ? String(rec.decimals) : decimals;
      totalSupply =
        rec.totalSupply != null
          ? String(rec.totalSupply)
          : rec.total_supply != null
            ? String(rec.total_supply)
            : totalSupply;
      holdersCount =
        rec.holders != null
          ? (rec.holders as string | number)
          : rec.holderCount != null
            ? (rec.holderCount as string | number)
            : holdersCount;
      type = typeof rec.type === "string" ? rec.type : type;
      sourcesUsed.push("explorer_getToken");
    }
  } catch (err) {
    warnings.push(`getToken: ${errMsg(err)}`);
  }

  try {
    const v2 = await getTokenInfoV2(config, addr, options);
    if (v2) {
      name = v2.name ?? name;
      symbol = v2.symbol ?? symbol;
      decimals = v2.decimals ?? decimals;
      totalSupply = v2.total_supply ?? totalSupply;
      holdersCount = v2.holders ?? holdersCount;
      type = v2.type ?? type;
      exchangeRate = v2.exchange_rate ?? exchangeRate;
      circulatingMarketCap =
        v2.circulating_market_cap ?? circulatingMarketCap;
      sourcesUsed.push("explorer_v2_tokens");
    }
  } catch (err) {
    warnings.push(`getTokenInfoV2: ${errMsg(err)}`);
  }

  const holderLimit = Math.min(Math.max(options.holderLimit ?? 10, 1), 50);
  try {
    const holders = await getTokenHolders(config, addr, {
      limit: holderLimit,
      ...options,
    });
    if (holders?.items?.length) {
      for (const h of holders.items.slice(0, holderLimit)) {
        const a = h.address?.hash;
        if (a) {
          topHolders.push({
            address: a,
            value: String(h.value ?? "0"),
            ...(withLabels ? holderLabelFields(h.address) : {}),
          });
        }
      }
      sourcesUsed.push("explorer_v2_holders");
    }
  } catch (err) {
    warnings.push(`getTokenHolders: ${errMsg(err)}`);
    // Fallback: module API
    try {
      const mod = await getTokenHoldersModule(config, addr, 1, holderLimit, options);
      if (Array.isArray(mod)) {
        for (const row of mod.slice(0, holderLimit)) {
          if (row && typeof row === "object") {
            const r = row as Record<string, unknown>;
            const a =
              typeof r.address === "string"
                ? r.address
                : typeof (r.address as { hash?: string })?.hash === "string"
                  ? (r.address as { hash: string }).hash
                  : null;
            if (a) {
              topHolders.push({
                address: a,
                value: String(r.value ?? r.balance ?? "0"),
                ...(withLabels
                  ? { is_contract: null, name: null, is_verified: null }
                  : {}),
              });
            }
          }
        }
        if (topHolders.length) sourcesUsed.push("explorer_module_holders");
      }
    } catch (err2) {
      warnings.push(`getTokenHoldersModule: ${errMsg(err2)}`);
    }
  }

  let transfersCount: string | null | undefined;
  if (options.includeCounters === true) {
    try {
      const counters = await getTokenCounters(config, addr, options);
      const raw = counters?.transfers_count;
      transfersCount = raw == null || String(raw).trim() === "" ? null : String(raw);
      sourcesUsed.push("explorer_v2_counters");
    } catch (err) {
      warnings.push(`getTokenCounters: ${errMsg(err)}`);
      transfersCount = null;
    }
  }

  if (sourcesUsed.length === 0) {
    return explorerSoftFail(
      "All BlockScout token overview sources failed",
      { path: `/tokens/${addr}`, warnings },
    );
  }

  return {
    ok: true,
    source: "blockscout",
    partial: sourcesUsed.length < 2 || topHolders.length === 0,
    warnings: warnings.length ? warnings : undefined,
    data: {
      contractAddress: addr,
      name,
      symbol,
      decimals,
      totalSupply,
      holdersCount,
      type,
      exchangeRate,
      circulatingMarketCap,
      topHolders,
      ...(transfersCount !== undefined ? { transfers_count: transfersCount } : {}),
      sourcesUsed,
      note:
        `BlockScout public explorer data (${explorerUiHost(options.explorerApi ?? config.explorerApi)}). ` +
        "Holder lists and counters can lag; not a price oracle.",
    },
  };
}

export interface ContractAbiData {
  address: string;
  verified: boolean;
  abi: unknown;
  abiRaw?: string;
  contractName?: string | null;
  compilerVersion?: string | null;
  optimizationUsed?: string | null;
  proxy?: string | null;
  implementation?: string | null;
  sourcesUsed: string[];
  note: string;
}

/**
 * Verified contract ABI (+ light verification meta). Fail-soft.
 * Truncates huge ABIs only via parse; returns full ABI JSON when available.
 */
function blankToNull(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export async function getContractAbiSoft(
  config: AppConfig,
  address: string,
  read?: ExplorerGetOptions & { extendedVerification?: boolean },
): Promise<ExplorerSoftResult<ContractAbiData>> {
  const addr = assertAddress(address);
  const warnings: string[] = [];
  const sourcesUsed: string[] = [];
  let abiRaw = "";
  let contractName: string | null = null;
  let compilerVersion: string | null = null;
  let optimizationUsed: string | null = null;
  let proxy: string | null = null;
  let implementation: string | null = null;
  let evmVersion: string | null = null;
  let optimizerRuns: string | null = null;
  let licenseType: string | null = null;

  try {
    abiRaw = await getContractAbi(config, addr, read);
    if (abiRaw && abiRaw !== "Contract source code not verified") {
      sourcesUsed.push("explorer_getabi");
    } else {
      warnings.push("getabi: contract not verified or empty ABI");
      abiRaw = "";
    }
  } catch (err) {
    warnings.push(`getabi: ${errMsg(err)}`);
  }

  try {
    const src = await getContractSourceCode(config, addr, read);
    const first = src[0];
    if (first) {
      sourcesUsed.push("explorer_getsourcecode");
      contractName = first.ContractName ?? null;
      compilerVersion = first.CompilerVersion ?? null;
      optimizationUsed = first.OptimizationUsed ?? null;
      proxy = first.Proxy ?? null;
      implementation = first.Implementation ?? null;
      evmVersion = blankToNull(first.EVMVersion);
      optimizerRuns = blankToNull(first.Runs);
      licenseType = blankToNull(first.LicenseType);
      if (!abiRaw && first.ABI && first.ABI !== "Contract source code not verified") {
        abiRaw = first.ABI;
      }
    }
  } catch (err) {
    warnings.push(`getsourcecode: ${errMsg(err)}`);
  }

  if (!abiRaw && sourcesUsed.length === 0) {
    return explorerSoftFail("Could not load contract ABI from BlockScout", {
      path: `contract/getabi:${addr}`,
      warnings,
    });
  }

  let abi: unknown = null;
  let verified = false;
  if (abiRaw) {
    try {
      abi = JSON.parse(abiRaw);
      verified = Array.isArray(abi) && abi.length > 0;
    } catch {
      abi = abiRaw;
      verified = abiRaw.length > 2 && !/not verified/i.test(abiRaw);
    }
  }

  return {
    ok: true,
    source: "blockscout",
    partial: !verified,
    warnings: warnings.length ? warnings : undefined,
    data: {
      address: addr,
      verified,
      abi,
      abiRaw: typeof abi === "string" ? abiRaw : undefined,
      contractName,
      compilerVersion,
      optimizationUsed,
      proxy,
      implementation,
      ...(read?.extendedVerification
        ? { evmVersion, optimizerRuns, licenseType }
        : {}),
      sourcesUsed,
      note:
        "Verified ABI from BlockScout (Etherscan-compatible). " +
        "Unverified contracts return verified=false. Proxy fields when reported.",
    },
  };
}

export interface AddressActivityData {
  address: string;
  tokenTransfers: unknown[];
  internalTxs: unknown[];
  sourcesUsed: string[];
  note: string;
}

/**
 * Token transfer + internal-tx history sample for an address. Fail-soft.
 */
export async function getAddressActivitySoft(
  config: AppConfig,
  address: string,
  options: {
    page?: number;
    offset?: number;
    contractAddress?: string;
    includeInternal?: boolean;
  } & ExplorerGetOptions = {},
): Promise<ExplorerSoftResult<AddressActivityData>> {
  const addr = assertAddress(address);
  const page = options.page ?? 1;
  const offset = Math.min(Math.max(options.offset ?? 10, 1), 50);
  const warnings: string[] = [];
  const sourcesUsed: string[] = [];
  let tokenTransfers: unknown[] = [];
  let internalTxs: unknown[] = [];

  try {
    const transfers = await getAccountTokenTransfers(config, addr, {
      contractAddress: options.contractAddress,
      page,
      offset,
      explorerApi: options.explorerApi,
      apiKey: options.apiKey,
      explorerEnvVar: options.explorerEnvVar,
      timeoutMs: options.timeoutMs,
    });
    tokenTransfers = Array.isArray(transfers) ? transfers : [];
    sourcesUsed.push("explorer_tokentx");
  } catch (err) {
    warnings.push(`tokentx: ${errMsg(err)}`);
  }

  if (options.includeInternal !== false) {
    try {
      const internal = await getAccountInternalTxs(
        config,
        addr,
        page,
        offset,
        "desc",
        options,
      );
      internalTxs = Array.isArray(internal) ? internal : [];
      sourcesUsed.push("explorer_txlistinternal");
    } catch (err) {
      warnings.push(`txlistinternal: ${errMsg(err)}`);
    }
  }

  if (sourcesUsed.length === 0) {
    return explorerSoftFail(
      "BlockScout address activity sources failed",
      { path: `account/activity:${addr}`, warnings },
    );
  }

  return {
    ok: true,
    source: "blockscout",
    partial: warnings.length > 0,
    warnings: warnings.length ? warnings : undefined,
    data: {
      address: addr,
      tokenTransfers,
      internalTxs,
      sourcesUsed,
      note:
        "Recent ERC-20 transfers and internal txs from BlockScout (paginated samples). " +
        "Not a full archive; empty arrays can mean no activity or upstream gaps.",
    },
  };
}

/**
 * Event logs via explorer module API with soft-fail envelope.
 */
export async function getLogsSoft(
  config: AppConfig,
  options: {
    address?: string;
    fromBlock?: number | string;
    toBlock?: number | string;
    topic0?: string;
    topic1?: string;
    topic0_1_opr?: "and" | "or";
    page?: number;
    offset?: number;
  },
): Promise<
  ExplorerSoftResult<{
    logs: unknown[];
    count: number;
    truncated: boolean;
    window: ExplorerLogWindow;
    note: string;
  }>
> {
  const offset = options.offset ?? DEFAULT_GETLOGS_OFFSET;
  const page = options.page ?? DEFAULT_GETLOGS_PAGE;
  const fromBlock = options.fromBlock ?? 0;
  const toBlock = options.toBlock ?? "latest";
  try {
    const logs = await getLogs(config, {
      ...options,
      offset,
      page,
      fromBlock,
      toBlock,
    });
    const arr = Array.isArray(logs) ? logs : [];
    const { truncated, window } = explorerLogsWindow(logs, {
      fromBlock,
      toBlock,
      page,
      offset,
    });
    return {
      ok: true,
      source: "blockscout",
      data: {
        logs: arr,
        count: arr.length,
        truncated,
        window,
        note: EXPLORER_LOGS_NOT_FULL_HISTORY,
      },
    };
  } catch (err) {
    return explorerSoftFail(errMsg(err), {
      path: "logs/getLogs",
    });
  }
}
