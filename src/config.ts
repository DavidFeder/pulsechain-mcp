import { z } from "zod";
import {
  DEFAULT_ETHEREUM_EXPLORER_API,
  DEFAULT_ETHEREUM_RPC_URLS,
  DEFAULT_EXPLORER_API,
  DEFAULT_HTTP_TIMEOUT_MS,
  DEFAULT_LOG_LEVEL,
  DEFAULT_PULSEX_SUBGRAPH_V1,
  DEFAULT_PULSEX_SUBGRAPH_V2,
  DEFAULT_RPC_URLS,
  DEFAULT_TESTNET_EXPLORER_API,
  DEFAULT_TESTNET_PULSEX_SUBGRAPH_V1,
  DEFAULT_TESTNET_PULSEX_SUBGRAPH_V2,
  DEFAULT_TESTNET_RPC_URLS,
} from "./constants.js";
import { logger } from "./logger.js";
import type { AppConfig, LogLevel, PulseNetwork } from "./types.js";
import { ConfigError } from "./utils/errors.js";
import { AGENT_WALLET_ENABLE_WARNING } from "./wallet/types.js";

const envSchema = z.object({
  /** Comma- or newline-separated ordered RPC list (preferred). */
  PULSECHAIN_RPC_URLS: z.string().optional(),
  /** Legacy single RPC — prepended when set (backward compatible). */
  PULSECHAIN_RPC_URL: z.string().optional(),
  /** mainnet (default) | testnet — selects default RPC list when none set. */
  PULSECHAIN_NETWORK: z.enum(["mainnet", "testnet"]).optional(),
  /** Optional explicit testnet list (used when network=testnet and no URLS/URL). */
  PULSECHAIN_TESTNET_RPC_URLS: z.string().optional(),
  PULSECHAIN_EXPLORER_API: z.string().url().optional(),
  /**
   * Ethereum mainnet research reads only. Unset does not change PulseChain
   * RPC resolution. Public defaults apply on an explicit chain=ethereum read.
   */
  ETHEREUM_RPC_URLS: z.string().optional(),
  ETHEREUM_RPC_URL: z.string().optional(),
  ETHEREUM_EXPLORER_API: z.string().url().optional().or(z.literal("")),
  ETHEREUM_EXPLORER_API_KEY: z.string().optional(),
  PULSEX_SUBGRAPH_V1: z.string().url().optional().or(z.literal("")),
  PULSEX_SUBGRAPH_V2: z.string().url().optional().or(z.literal("")),
  AGENT_WALLET_ENABLED: z
    .enum(["true", "false", "1", "0", ""])
    .optional()
    .default("false"),
  AGENT_WALLET_MASTER_KEY: z.string().optional(),
  AGENT_WALLET_DIR: z.string().optional(),
  AGENT_WALLET_MRTR_SECRET: z.string().optional(),
  /**
   * When true, refuse wallet writes if another live process owns AGENT_WALLET_DIR.
   * Do not default here — wallets-on vs research-only is resolved in loadConfig
   * after AGENT_WALLET_ENABLED is known. Wallets-on: unset/empty → true.
   * Explicit false/0 stays warn-only. Research-only unset/empty stays false.
   */
  AGENT_WALLET_MULTIPROC_STRICT: z
    .enum(["true", "false", "1", "0", ""])
    .optional(),
  HTTP_TRANSPORT_PORT: z.string().optional(),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).optional(),
  HTTP_TIMEOUT_MS: z.string().optional(),
  /**
   * slim (default) omits the 15 deprecated pulsechain_* chain aliases.
   * full registers them for older prompts.
   */
  PULSECHAIN_TOOL_PROFILE: z.enum(["slim", "full"]).optional(),
});

function parseBool(value: string | undefined): boolean {
  return value === "true" || value === "1";
}

/**
 * Wallets-on: unset/empty → strict (true). Explicit false/0 → warn-only.
 * Research-only: unset/empty → false (historic). Explicit true/1 still strict.
 */
function resolveAgentWalletMultiprocStrict(
  raw: string | undefined,
  agentWalletEnabled: boolean,
): boolean {
  if (raw === undefined || raw === "") {
    return agentWalletEnabled;
  }
  return parseBool(raw);
}

/**
 * Parse a non-negative finite number from env (empty/missing → fallback).
 * Rejects scientific notation and hex-looking strings for clearer misconfig errors
 * (aligned with wallet PLS parsing posture — prefer plain decimals).
 */
function parseNonNegNumber(
  value: string | undefined,
  fallback: number,
  name: string,
): number {
  if (value === undefined || value.trim() === "") {
    return fallback;
  }
  const trimmed = value.trim();
  if (/[eE]/.test(trimmed) || /^0[xX]/.test(trimmed)) {
    throw new ConfigError(
      `${name} must be a plain decimal number (no scientific notation or hex); got "${value}". ` +
        `Example: ${fallback}`,
    );
  }
  const n = Number(trimmed);
  if (!Number.isFinite(n)) {
    throw new ConfigError(
      `${name} must be a finite number (got "${value}"). Example: ${fallback}`,
    );
  }
  if (n < 0) {
    throw new ConfigError(`${name} must be >= 0 (got ${n})`);
  }
  return n;
}

/**
 * Validate AGENT_WALLET_MASTER_KEY when wallets are enabled.
 * Prefer 64-char hex (raw AES); passphrase form must be long enough to be intentional.
 */
export function assertMasterKeyConfigured(masterKey: string): void {
  const key = masterKey.trim();
  if (key.length === 0) {
    throw new ConfigError(
      "AGENT_WALLET_MASTER_KEY is empty after trim. Prefer write-only: " +
        "node scripts/generate-wallet-env.mjs (never prints the key) or " +
        "node scripts/install-for-host.mjs --host <grok|cursor|claude|codex> --mode wallets " +
        "(launcher + gitignored .env.wallet; do not embed AGENT_WALLET_MASTER_KEY in host config). " +
        "Or set AGENT_WALLET_ENABLED=false for research-only.",
    );
  }
  const hexBody = key.startsWith("0x") || key.startsWith("0X") ? key.slice(2) : key;
  const isRawHex = /^[0-9a-fA-F]{64}$/.test(hexBody);
  if (isRawHex) return;
  if (key.length < 16) {
    throw new ConfigError(
      `AGENT_WALLET_MASTER_KEY passphrase is too short (${key.length} chars). ` +
        `Use a 64-char hex AES key (preferred) or at least 16 characters. ` +
        `Write-only (never prints the key): node scripts/generate-wallet-env.mjs ` +
        `or node scripts/install-for-host.mjs --mode wallets (launcher + .env.wallet; ` +
        `do not embed the key in host config). Or set AGENT_WALLET_ENABLED=false.`,
    );
  }
}

function emptyToUndefined(value: string | undefined): string | undefined {
  if (value === undefined || value === "") return undefined;
  return value;
}

/**
 * Format zod issues into a short actionable message.
 */
export function formatEnvValidationError(error: z.ZodError): string {
  const parts = error.issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join(".") : "(root)";
    return `${path}: ${issue.message}`;
  });
  return (
    `Invalid environment configuration:\n  - ${parts.join("\n  - ")}\n` +
    `See .env.example for valid variables (PULSECHAIN_RPC_URLS, AGENT_WALLET_*, LOG_LEVEL, …).`
  );
}

/**
 * Split a multi-URL env string on commas and/or newlines; trim; drop empties.
 * Validates each entry as an absolute http(s) URL.
 */
export function parseRpcUrlList(raw: string | undefined): string[] {
  if (raw === undefined || raw.trim() === "") return [];
  const parts = raw
    .split(/[,\n\r]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const out: string[] = [];
  for (const p of parts) {
    let url: URL;
    try {
      url = new URL(p);
    } catch {
      throw new ConfigError(
        `Invalid RPC URL in list: "${p}". Use absolute http(s) URLs, comma-separated. ` +
          `Example: http://127.0.0.1:8545,https://rpc.pulsechain.com`,
      );
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new ConfigError(
        `RPC URL must use http or https (got "${url.protocol}" in ${p})`,
      );
    }
    // Normalize: drop trailing slash for stable comparison (except root-only)
    const normalized =
      url.pathname === "/" && !url.search && !url.hash
        ? `${url.origin}`
        : p.replace(/\/+$/, "");
    out.push(normalized === "" ? p : normalized);
  }
  return out;
}

/**
 * Build ordered RPC list:
 * 1. URLs from PULSECHAIN_RPC_URLS (or testnet list when applicable)
 * 2. Prepend PULSECHAIN_RPC_URL if set and not already first
 * 3. If still empty → network defaults (mainnet public list, or official testnet RPC)
 *
 * Deduplicates case-sensitively after normalization while preserving order.
 */
export function resolveRpcUrls(options: {
  rpcUrlsRaw?: string;
  rpcUrlSingle?: string;
  network?: PulseNetwork;
  testnetRpcUrlsRaw?: string;
}): string[] {
  const network: PulseNetwork = options.network ?? "mainnet";
  let fromList = parseRpcUrlList(options.rpcUrlsRaw);

  // If only testnet list provided while on testnet and main list empty
  if (fromList.length === 0 && network === "testnet") {
    fromList = parseRpcUrlList(options.testnetRpcUrlsRaw);
  }

  const single = emptyToUndefined(options.rpcUrlSingle);
  if (single) {
    const [normalized] = parseRpcUrlList(single);
    if (!normalized) {
      throw new ConfigError(
        `Invalid PULSECHAIN_RPC_URL: "${single}". Use an absolute http(s) URL.`,
      );
    }
    if (fromList.length === 0) {
      fromList = [normalized];
    } else if (fromList[0] !== normalized) {
      // Prepend legacy single URL so it keeps highest priority
      fromList = [normalized, ...fromList.filter((u) => u !== normalized)];
    }
  }

  if (fromList.length === 0) {
    fromList =
      network === "testnet"
        ? [...DEFAULT_TESTNET_RPC_URLS]
        : [...DEFAULT_RPC_URLS];
  }

  // Dedupe preserving order
  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const u of fromList) {
    if (!seen.has(u)) {
      seen.add(u);
      deduped.push(u);
    }
  }
  if (deduped.length === 0) {
    throw new ConfigError(
      "No RPC URLs configured. Set PULSECHAIN_RPC_URLS or PULSECHAIN_RPC_URL.",
    );
  }
  return deduped;
}

/**
 * Ordered Ethereum RPC list. Does not read PulseChain env or defaults.
 * Empty input with `useDefaults` returns the public mainnet list.
 * Empty input without defaults returns `[]` (startup validation).
 */
function parseEthereumRpcList(
  raw: string | undefined,
  label: string,
): string[] {
  try {
    return parseRpcUrlList(raw);
  } catch (err) {
    if (err instanceof ConfigError) {
      throw new ConfigError(
        err.message.replace("Invalid RPC URL in list", `Invalid ${label}`),
      );
    }
    throw err;
  }
}

export function resolveEthereumRpcUrls(options: {
  rpcUrlsRaw?: string;
  rpcUrlSingle?: string;
  useDefaults: boolean;
}): string[] {
  let fromList = parseEthereumRpcList(options.rpcUrlsRaw, "ETHEREUM_RPC_URLS");
  const single = emptyToUndefined(options.rpcUrlSingle);
  if (single) {
    const [normalized] = parseEthereumRpcList(single, "ETHEREUM_RPC_URL");
    if (!normalized) {
      throw new ConfigError(
        `Invalid ETHEREUM_RPC_URL: "${single}". Use an absolute http(s) URL.`,
      );
    }
    if (fromList.length === 0) {
      fromList = [normalized];
    } else if (fromList[0] !== normalized) {
      fromList = [normalized, ...fromList.filter((u) => u !== normalized)];
    }
  }

  if (fromList.length === 0) {
    if (!options.useDefaults) return [];
    fromList = [...DEFAULT_ETHEREUM_RPC_URLS];
  }

  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const u of fromList) {
    if (!seen.has(u)) {
      seen.add(u);
      deduped.push(u);
    }
  }
  if (deduped.length === 0) {
    throw new ConfigError(
      "No Ethereum RPC URLs configured. Set ETHEREUM_RPC_URLS or ETHEREUM_RPC_URL, " +
        "or omit both so an Ethereum read uses the public defaults.",
    );
  }
  return deduped;
}

/**
 * RPC list and explorer base for one Ethereum research read.
 * Public defaults apply here. PulseChain `rpcUrls` / `explorerApi` are not used.
 */
export function ethereumReadTargets(config: {
  ethereumRpcUrlsRaw?: string;
  ethereumRpcUrlSingle?: string;
  ethereumExplorerApi?: string;
  ethereumExplorerApiKey?: string;
  httpTimeoutMs?: number;
}): {
  rpcUrls: string[];
  explorerApi: string;
  explorerApiKey?: string;
} {
  const rpcUrls = resolveEthereumRpcUrls({
    rpcUrlsRaw: config.ethereumRpcUrlsRaw,
    rpcUrlSingle: config.ethereumRpcUrlSingle,
    useDefaults: true,
  });
  return {
    rpcUrls,
    explorerApi: config.ethereumExplorerApi ?? DEFAULT_ETHEREUM_EXPLORER_API,
    explorerApiKey: emptyToUndefined(config.ethereumExplorerApiKey),
  };
}

/**
 * Parse environment into AppConfig.
 * AGENT_WALLET_ENABLED defaults to false (research-only). Signing is opt-in:
 * set AGENT_WALLET_ENABLED=true and a master key. Enabled without a master key
 * fails startup. Throws ConfigError on invalid env (fail early, clear message).
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    throw new ConfigError(formatEnvValidationError(parsed.error));
  }
  const e = parsed.data;

  const portRaw = emptyToUndefined(e.HTTP_TRANSPORT_PORT);
  let httpTransportPort: number | undefined;
  if (portRaw !== undefined) {
    const p = Number(portRaw);
    if (!Number.isInteger(p) || p < 1 || p > 65535) {
      throw new ConfigError(
        `HTTP_TRANSPORT_PORT must be an integer 1–65535 (got "${portRaw}"). ` +
          `Leave empty for stdio (Claude Desktop / Cursor).`,
      );
    }
    httpTransportPort = p;
  }

  // Zod already enums mainnet|testnet; default mainnet when unset.
  const network: PulseNetwork = e.PULSECHAIN_NETWORK ?? "mainnet";

  let rpcUrls: string[];
  try {
    rpcUrls = resolveRpcUrls({
      rpcUrlsRaw: e.PULSECHAIN_RPC_URLS,
      rpcUrlSingle: e.PULSECHAIN_RPC_URL,
      network,
      testnetRpcUrlsRaw: e.PULSECHAIN_TESTNET_RPC_URLS,
    });
  } catch (err) {
    if (err instanceof ConfigError) throw err;
    throw new ConfigError(
      err instanceof Error ? err.message : String(err),
    );
  }
  const rpcUrl = rpcUrls[0]!;

  const ethereumRpcUrlsRaw = emptyToUndefined(e.ETHEREUM_RPC_URLS);
  const ethereumRpcUrlSingle = emptyToUndefined(e.ETHEREUM_RPC_URL);
  const ethereumExplorerApi = emptyToUndefined(e.ETHEREUM_EXPLORER_API);
  const ethereumExplorerApiKey = emptyToUndefined(
    e.ETHEREUM_EXPLORER_API_KEY?.trim(),
  );
  if (ethereumRpcUrlsRaw || ethereumRpcUrlSingle) {
    const checked = resolveEthereumRpcUrls({
      rpcUrlsRaw: ethereumRpcUrlsRaw,
      rpcUrlSingle: ethereumRpcUrlSingle,
      useDefaults: false,
    });
    if (checked.length === 0) {
      throw new ConfigError(
        "ETHEREUM_RPC_URLS / ETHEREUM_RPC_URL did not contain a usable http(s) URL.",
      );
    }
  }
  const ethereumConfigured = Boolean(
    ethereumRpcUrlsRaw ||
      ethereumRpcUrlSingle ||
      ethereumExplorerApi ||
      ethereumExplorerApiKey,
  );

  const agentWalletEnabled = parseBool(e.AGENT_WALLET_ENABLED);
  const agentWalletMasterKey = emptyToUndefined(
    e.AGENT_WALLET_MASTER_KEY?.trim(),
  );

  // Fail early: wallets opted in without master key
  if (agentWalletEnabled && !agentWalletMasterKey) {
    throw new ConfigError(
      "AGENT_WALLET_ENABLED=true requires AGENT_WALLET_MASTER_KEY. " +
        "Write-only (never prints the key): node scripts/generate-wallet-env.mjs " +
        "or node scripts/install-for-host.mjs --host <grok|cursor|claude|codex> --mode wallets " +
        "(host entry = scripts/start-wallet-mcp.mjs + gitignored .env.wallet; " +
        "do not embed AGENT_WALLET_MASTER_KEY in host config or chat). " +
        "For research-only (no signing): leave AGENT_WALLET_ENABLED unset or false. " +
        "One MCP process → one unique AGENT_WALLET_DIR. See docs/BOOTSTRAP.md.",
    );
  }
  if (agentWalletEnabled && agentWalletMasterKey) {
    assertMasterKeyConfigured(agentWalletMasterKey);
  }

  // Optional leftover MRTR secret (wallet writes no longer require confirm/MRTR).
  // If set, still require a usable length so a typo is not silently ignored.
  const mrtr = emptyToUndefined(e.AGENT_WALLET_MRTR_SECRET?.trim());
  if (mrtr && Buffer.byteLength(mrtr, "utf8") < 32) {
    throw new ConfigError(
      "AGENT_WALLET_MRTR_SECRET must be at least 32 bytes UTF-8 when set " +
        `(got ${Buffer.byteLength(mrtr, "utf8")} bytes). ` +
        "This secret is unused for wallet writes (funding authorizes). " +
        "Do not reuse AGENT_WALLET_MASTER_KEY.",
    );
  }

  const walletDirRaw = e.AGENT_WALLET_DIR;
  const agentWalletDir =
    walletDirRaw === undefined || walletDirRaw.trim() === ""
      ? "./data/wallets"
      : walletDirRaw.trim();
  if (agentWalletEnabled && agentWalletDir.includes("\0")) {
    throw new ConfigError(
      "AGENT_WALLET_DIR contains an invalid null character. Use a normal filesystem path.",
    );
  }

  const httpTimeoutMs = parseNonNegNumber(
    e.HTTP_TIMEOUT_MS,
    DEFAULT_HTTP_TIMEOUT_MS,
    "HTTP_TIMEOUT_MS",
  );
  if (httpTimeoutMs < 1000) {
    throw new ConfigError(
      `HTTP_TIMEOUT_MS must be at least 1000ms (got ${httpTimeoutMs})`,
    );
  }

  const agentWalletMultiprocStrict = resolveAgentWalletMultiprocStrict(
    e.AGENT_WALLET_MULTIPROC_STRICT,
    agentWalletEnabled,
  );
  if (agentWalletEnabled) {
    logger.warn(AGENT_WALLET_ENABLE_WARNING, {
      masterKeyConfigured: true,
      rpcCount: rpcUrls.length,
      multiprocStrict: agentWalletMultiprocStrict,
    });
  }

  return {
    rpcUrls,
    rpcUrl,
    network,
    explorerApi:
      e.PULSECHAIN_EXPLORER_API ??
      (network === "testnet"
        ? DEFAULT_TESTNET_EXPLORER_API
        : DEFAULT_EXPLORER_API),
    pulseXSubgraphV1:
      emptyToUndefined(e.PULSEX_SUBGRAPH_V1) ??
      (network === "testnet"
        ? DEFAULT_TESTNET_PULSEX_SUBGRAPH_V1
        : DEFAULT_PULSEX_SUBGRAPH_V1),
    pulseXSubgraphV2:
      emptyToUndefined(e.PULSEX_SUBGRAPH_V2) ??
      (network === "testnet"
        ? DEFAULT_TESTNET_PULSEX_SUBGRAPH_V2
        : DEFAULT_PULSEX_SUBGRAPH_V2),
    agentWalletEnabled,
    agentWalletMasterKey,
    agentWalletDir,
    agentWalletMultiprocStrict,
    httpTransportPort,
    logLevel: (e.LOG_LEVEL ?? DEFAULT_LOG_LEVEL) as LogLevel,
    httpTimeoutMs,
    toolProfile: e.PULSECHAIN_TOOL_PROFILE ?? "slim",
    ethereumRpcUrlsRaw,
    ethereumRpcUrlSingle,
    ethereumExplorerApi,
    ethereumExplorerApiKey,
    ethereumConfigured,
  };
}
