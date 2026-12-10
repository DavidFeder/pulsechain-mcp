/** Shared types for PulseChain MCP */

export type LogLevel = "debug" | "info" | "warn" | "error";

export type ToolCategory =
  | "chain"
  | "analytics"
  | "wallet"
  | "health"
  | "system";

export type PulseNetwork = "mainnet" | "testnet";

/**
 * slim (default): canonical tools only — the 15 deprecated `pulsechain_*`
 * chain aliases are not registered.
 * full: also register those aliases for older prompts.
 */
export type ToolProfile = "slim" | "full";

export interface AppConfig {
  /**
   * Ordered RPC endpoints (local → LAN → public when user-configured).
   * At least one entry. Failover tries in this order.
   */
  rpcUrls: string[];
  /**
   * Primary RPC URL — always `rpcUrls[0]` for backward compatibility with
   * single-RPC callers and older health payloads.
   */
  rpcUrl: string;
  /** Active network: mainnet (369) or testnet (943) */
  network: PulseNetwork;
  explorerApi: string;
  pulseXSubgraphV1: string;
  pulseXSubgraphV2: string;
  agentWalletEnabled: boolean;
  agentWalletMasterKey: string | undefined;
  agentWalletDir: string;
  /**
   * When true, wallet write/sign paths refuse if AGENT_WALLET_DIR appears shared
   * with another live process (multiProcessRisk). When wallets are enabled,
   * unset/empty env is true. Explicit false/0 is warn-only opt-out. Research-only
   * unset stays false. Not a distributed lock.
   */
  agentWalletMultiprocStrict: boolean;
  /**
   * When set, start optional Streamable HTTP (dual-era createMcpHandler) on
   * this port for local testing only — `/mcp` + `/health`, not legacy SSE.
   */
  httpTransportPort: number | undefined;
  logLevel: LogLevel;
  httpTimeoutMs: number;
  /**
   * Which tool surface to register. Omitted on partial test configs means slim
   * (legacy `pulsechain_*` aliases hidden). `loadConfig` always sets this.
   */
  toolProfile?: ToolProfile;
  /**
   * Raw `ETHEREUM_RPC_URLS`. Unset until an Ethereum read, which then applies
   * public defaults. Never mixed into `rpcUrls`.
   */
  ethereumRpcUrlsRaw?: string;
  /** Raw `ETHEREUM_RPC_URL`. Prepended to the Ethereum list when set. */
  ethereumRpcUrlSingle?: string;
  /** Explicit `ETHEREUM_EXPLORER_API`. Unset means the public Blockscout default on an Ethereum read. */
  ethereumExplorerApi?: string;
  /** Optional explorer key. Never returned by tools. */
  ethereumExplorerApiKey?: string;
  /** True when any `ETHEREUM_*` variable was set. Does not change PulseChain defaults. */
  ethereumConfigured?: boolean;
}

/**
 * Per-endpoint health vocabulary for tools/agents.
 * - healthy: recent success, not cooling down
 * - degraded: usable but elevated recent failures or high latency
 * - cool-down: temporary skip after failure (failover still can fall back later)
 * - unreachable: failed and never succeeded (or still cooling with no prior success)
 * - unknown: configured but not yet exercised by traffic or probes
 */
export type RpcHealthStatus =
  | "healthy"
  | "degraded"
  | "cool-down"
  | "unreachable"
  | "unknown";

/** Per-endpoint health snapshot for status tools/resources (no secrets). */
export interface RpcEndpointStatus {
  url: string;
  /** Structured status (preferred for agents) */
  status: RpcHealthStatus;
  /** Legacy boolean: true only when status === "healthy" */
  healthy: boolean;
  failures: number;
  lastError?: string;
  lastSuccessAt?: string;
  lastFailureAt?: string;
  cooldownUntil?: string;
  /** Last successful round-trip latency in ms (passive traffic or probe) */
  lastLatencyMs?: number;
  /** EWMA-ish average of recent success latencies (ms), when available */
  avgLatencyMs?: number;
  /** True if this URL is the currently selected active endpoint */
  isActive?: boolean;
}

export interface RpcStatusSnapshot {
  network: PulseNetwork;
  chainId: number;
  rpcUrls: string[];
  primaryRpcUrl: string;
  activeRpcUrl: string | null;
  endpoints: RpcEndpointStatus[];
  /** Counts by status for quick summary */
  summary: Record<RpcHealthStatus, number>;
  priorityNote: string;
  /** ISO timestamp when snapshot was taken */
  checkedAt: string;
}

/** JSON envelope returned by tools (serialized as text content). */
export interface ToolResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
  code?: string;
  warnings?: string[];
}

export interface AddressBalance {
  address: `0x${string}`;
  balanceWei: string;
  balancePls: string;
}

export interface TokenBalance {
  token: `0x${string}`;
  owner: `0x${string}`;
  balanceRaw: string;
  decimals: number;
  symbol?: string;
  name?: string;
  balanceFormatted?: string;
  /**
   * True when balanceOf succeeded. When false, `balanceRaw` is "0" as a safe
   * placeholder and is **not** a confirmed zero holding — see `balanceError`.
   */
  balanceOk?: boolean;
  /** Present when balanceOk is false (failed RPC/multicall read). */
  balanceError?: string;
}

export interface Erc20Metadata {
  address: `0x${string}`;
  name: string;
  symbol: string;
  decimals: number;
}

export type SubgraphVersion = "v1" | "v2";

export interface HealthStatus {
  server: string;
  version: string;
  chainId: number;
  network: PulseNetwork;
  rpcUrl: string;
  rpcUrls: string[];
  activeRpcUrl: string | null;
  explorerApi: string;
  pulseXSubgraphV1Configured: boolean;
  pulseXSubgraphV2Configured: boolean;
  agentWalletEnabled: boolean;
  httpTransportEnabled: boolean;
  /** slim hides deprecated pulsechain_* chain aliases; full registers them. */
  toolProfile: ToolProfile;
  /**
   * Present only when `network === "testnet"` and explorer and/or PulseX
   * subgraph URLs still use the shipped mainnet defaults.
   */
  networkMismatch?: NetworkMismatchInfo;
  /**
   * Present only when an `ETHEREUM_*` variable is set. Omitted otherwise so
   * the default health payload stays PulseChain-only.
   */
  ethereum?: EthereumHealthSection;
}

/** Research-only Ethereum RPC section. No secrets and no signing. */
export interface EthereumHealthSection {
  researchOnly: true;
  signing: false;
  chainId: 1;
  nativeSymbol: "ETH";
  usingPublicRpcDefaults: boolean;
  rpcUrls: string[];
  primaryRpcUrl: string;
  activeRpcUrl: string | null;
  explorerApi: string;
  endpoints: RpcEndpointStatus[];
  summary: Record<RpcHealthStatus, number>;
}

/** Loud testnet-vs-mainnet-default explorer/subgraph mismatch (omit when absent). */
export interface NetworkMismatchInfo {
  warning: string;
  explorerApiIsMainnetDefault: boolean;
  pulseXSubgraphV1IsMainnetDefault: boolean;
  pulseXSubgraphV2IsMainnetDefault: boolean;
}
