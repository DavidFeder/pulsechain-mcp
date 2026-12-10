import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { ethereumReadTargets } from "../config.js";
import {
  ETHEREUM_CHAIN_ID,
  ETHEREUM_NATIVE_SYMBOL,
  SERVER_NAME,
  SERVER_VERSION,
} from "../constants.js";
import { snapshotPoolEndpoints } from "../data/multiRpc.js";
import {
  chainIdForConfig,
  getActiveRpcUrl,
  getChainId,
  getRpcStatusSnapshot,
  networkMismatchForConfig,
  probeRpcEndpoints,
} from "../data/rpc.js";
import type { AppConfig, EthereumHealthSection, HealthStatus } from "../types.js";
import { ok } from "../utils/result.js";
import { registerTool } from "./define.js";
import {
  healthToolOutputSchema,
  rpcHealthToolOutputSchema,
} from "./outputSchemas.js";

function redactExplorerApi(value: string): string {
  return value.replace(/([?&]api[_-]?key=)[^&]*/gi, "$1[REDACTED]");
}

/**
 * Ethereum RPC section. Undefined when no ETHEREUM_* variable is set, so the
 * default health JSON stays identical to the PulseChain-only payload.
 */
export function ethereumHealthSection(
  cfg: AppConfig,
): EthereumHealthSection | undefined {
  if (!cfg.ethereumConfigured) return undefined;
  const targets = ethereumReadTargets(cfg);
  const pool = snapshotPoolEndpoints("ethereum", targets.rpcUrls);
  return {
    researchOnly: true,
    signing: false,
    chainId: ETHEREUM_CHAIN_ID as 1,
    nativeSymbol: ETHEREUM_NATIVE_SYMBOL as "ETH",
    usingPublicRpcDefaults:
      !cfg.ethereumRpcUrlsRaw && !cfg.ethereumRpcUrlSingle,
    rpcUrls: targets.rpcUrls,
    primaryRpcUrl: targets.rpcUrls[0] ?? "",
    activeRpcUrl: pool.activeRpcUrl,
    explorerApi: redactExplorerApi(targets.explorerApi),
    endpoints: pool.endpoints,
    summary: pool.summary,
  };
}

export function buildHealth(cfg: AppConfig): HealthStatus {
  const networkMismatch = networkMismatchForConfig(cfg);
  const ethereum = ethereumHealthSection(cfg);
  return {
    server: SERVER_NAME,
    version: SERVER_VERSION,
    chainId: chainIdForConfig(cfg),
    network: cfg.network,
    rpcUrl: cfg.rpcUrl,
    rpcUrls: [...cfg.rpcUrls],
    activeRpcUrl: getActiveRpcUrl(),
    explorerApi: cfg.explorerApi,
    pulseXSubgraphV1Configured: Boolean(cfg.pulseXSubgraphV1),
    pulseXSubgraphV2Configured: Boolean(cfg.pulseXSubgraphV2),
    agentWalletEnabled: cfg.agentWalletEnabled,
    httpTransportEnabled: cfg.httpTransportPort !== undefined,
    toolProfile: cfg.toolProfile ?? "slim",
    ...(networkMismatch ? { networkMismatch } : {}),
    ...(ethereum ? { ethereum } : {}),
  };
}

/**
 * Health / status tools — no secrets in output.
 * Multi-RPC list + active endpoint are included; no private keys.
 */
export function registerHealthTools(
  server: McpServer,
  config: AppConfig,
): void {
  registerTool(server, config, {
    name: "pulsechain_health",
    description:
      "Report PulseChain MCP health: chain id, multi-RPC list and active endpoint, explorer/subgraph flags, agent wallet enabled. Never returns secrets.",
    category: "health",
    inputSchema: {},
    outputSchema: healthToolOutputSchema,
    handler: async (_args, cfg) => {
      return ok(buildHealth(cfg));
    },
  });

  registerTool(server, config, {
    name: "pulsechain_status",
    description:
      "Alias of pulsechain_health with optional verbose subgraph hosts and full RPC endpoint health (no secrets). Prefer get_rpc_health for dedicated RPC monitoring.",
    category: "health",
    inputSchema: {
      verbose: z
        .boolean()
        .optional()
        .default(false)
        .describe("Include subgraph hosts and per-RPC health details"),
    },
    outputSchema: healthToolOutputSchema,
    handler: async (args, cfg) => {
      const verbose = Boolean(args.verbose);
      const base: HealthStatus & {
        subgraphHosts?: { v1?: string; v2?: string };
        rpc?: ReturnType<typeof getRpcStatusSnapshot>;
      } = buildHealth(cfg);
      if (verbose) {
        base.subgraphHosts = {
          v1: safeHost(cfg.pulseXSubgraphV1),
          v2: safeHost(cfg.pulseXSubgraphV2),
        };
        base.rpc = getRpcStatusSnapshot({
          urls: cfg.rpcUrls,
          network: cfg.network,
          primaryRpcUrl: cfg.rpcUrl,
        });
      }
      return ok(base);
    },
  });

  /**
   * Dedicated multi-RPC health monitor (passive + optional light probe).
   * Does not change failover order; only observes / lightly probes.
   */
  registerTool(server, config, {
    name: "get_rpc_health",
    description:
      "Report health of all configured PulseChain RPC endpoints: status " +
      "(healthy | degraded | cool-down | unreachable | unknown), failure counts, " +
      "last success/failure times, latency when known. " +
      "primaryRpcUrl = configured first-priority URL (list order). " +
      "activeRpcUrl = last successful request or probe — not sticky and not a permanent primary " +
      "(probe may set active to the last probed endpoint). Failover still follows list order. " +
      "Default passive (no extra RPC load). Set probe=true for one sequential eth_blockNumber " +
      "per endpoint (max 8) plus a live eth_chainId check against configured 369/943 — do not spam. " +
      "No secrets returned. When an ETHEREUM_* variable is set, an ethereum section is included. When none are set, this payload stays PulseChain-only.",
    category: "health",
    inputSchema: {
      probe: z
        .boolean()
        .optional()
        .default(false)
        .describe(
          "If true, run one lightweight eth_blockNumber per endpoint (max 8, sequential) then return snapshot",
        ),
    },
    outputSchema: rpcHealthToolOutputSchema,
    handler: async (args, cfg) => {
      const probe = Boolean(args.probe);
      if (probe) {
        await probeRpcEndpoints({
          urls: cfg.rpcUrls,
          timeoutMs: Math.min(cfg.httpTimeoutMs, 10_000),
          maxProbes: 8,
        });
        if (cfg.ethereumConfigured) {
          const targets = ethereumReadTargets(cfg);
          await probeRpcEndpoints({
            urls: targets.rpcUrls,
            timeoutMs: Math.min(cfg.httpTimeoutMs, 10_000),
            maxProbes: 8,
            pool: "ethereum",
          });
        }
      }
      const snapshot = getRpcStatusSnapshot({
        urls: cfg.rpcUrls,
        network: cfg.network,
        primaryRpcUrl: cfg.rpcUrl,
      });
      const configuredChainId = chainIdForConfig(cfg);
      let rpcChainId: number | null = null;
      let rpcChainMatch: boolean | null = null;
      let rpcChainError: string | undefined;
      if (probe) {
        try {
          rpcChainId = await getChainId(cfg);
          rpcChainMatch = rpcChainId === configuredChainId;
        } catch (err) {
          rpcChainError =
            err instanceof Error ? err.message : String(err);
        }
      }
      const ethereum = ethereumHealthSection(cfg);
      return ok({
        ...snapshot,
        probed: probe,
        configuredChainId,
        rpcChainId,
        rpcChainMatch,
        ...(rpcChainError ? { rpcChainError } : {}),
        ...(ethereum ? { ethereum } : {}),
        hint: probe
          ? "Probe completed (sequential eth_blockNumber + live eth_chainId). activeRpcUrl may now be the last probed success — primaryRpcUrl remains the configured first priority. Prefer probe=false for routine checks. rpcChainMatch compares live eth_chainId to configured 369/943."
          : "Passive snapshot only — status is unknown until endpoints see traffic or you set probe=true. primaryRpcUrl = configured priority; activeRpcUrl = last success. Set probe=true to compare live eth_chainId to configuredChainId.",
      });
    },
  });
}

function safeHost(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(url).host;
  } catch {
    return undefined;
  }
}
