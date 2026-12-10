/**
 * PulseChain-first DexScreener market data tools (public API, no key).
 * chain=ethereum is a research read: no signing.
 */
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import {
  DEFAULT_DEXSCREENER_CHAIN,
  getDexScreenerBoostsLatest,
  getDexScreenerPair,
  getDexScreenerProfilesLatest,
  getDexScreenerTokenPairs,
  getDexScreenerTokens,
  searchDexScreenerPairs,
} from "../../data/dexscreener.js";
import { parseResearchChain } from "../../data/researchChain.js";
import type { AppConfig } from "../../types.js";
import { AppError } from "../../utils/errors.js";
import { ok } from "../../utils/result.js";
import { registerTool } from "../define.js";
import { researchChainField } from "../researchChainField.js";

/**
 * researchChainField defaults to pulsechain, and the old chainId schema default
 * did too. Applying both would hide an omitted argument and make
 * chain=ethereum with no chainId look like a conflict with chainId=pulsechain.
 * Same enum and description; the handler applies the PulseChain default.
 */
const dexChainField = researchChainField
  .removeDefault()
  .describe(researchChainField.description ?? "");

const chainIdSchema = z
  .string()
  .min(1)
  .describe(
    `DexScreener chain id (default: ${DEFAULT_DEXSCREENER_CHAIN} when omitted). ` +
      "When chain is omitted, this value is used. When chain is set, a different chainId is rejected.",
  );

const addressSchema = z
  .string()
  .regex(/^0x[a-fA-F0-9]{40}$/, "Expected 0x + 40 hex chars");

const CHAIN_NOTE =
  " Optional chain=ethereum is research-only and does not sign. Omit chain for the PulseChain default.";

/** Shared chain + chainId object so tests parse the same fields the tools advertise. */
export const dexScreenerChainArgsSchema = z.object({
  chain: dexChainField,
  chainId: chainIdSchema.optional(),
});

/**
 * Resolve DexScreener chainId from the optional research chain and chainId.
 * Omitted chain keeps today's chainId (or pulsechain). Disagreeing values throw.
 */
export function resolveDexScreenerChainId(args: {
  chain?: unknown;
  chainId?: unknown;
}): string {
  const chainOmitted = args.chain === undefined || args.chain === null;
  const chainIdText =
    typeof args.chainId === "string" && args.chainId.trim() !== ""
      ? args.chainId
      : undefined;

  if (chainOmitted) {
    return chainIdText ?? DEFAULT_DEXSCREENER_CHAIN;
  }

  const chain = parseResearchChain(args.chain);
  if (chainIdText === undefined) {
    return chain === "ethereum" ? "ethereum" : DEFAULT_DEXSCREENER_CHAIN;
  }

  const normalizedId = chainIdText.trim().toLowerCase();
  if (chain === "pulsechain") {
    if (normalizedId === "pulsechain") return DEFAULT_DEXSCREENER_CHAIN;
    throw new AppError(
      `chain "pulsechain" does not match chainId "${chainIdText}". Pass one value, or use the same chain.`,
      "VALIDATION_ERROR",
    );
  }
  if (normalizedId === "ethereum") return "ethereum";
  throw new AppError(
    `chain "ethereum" does not match chainId "${chainIdText}". Pass one value, or use the same chain.`,
    "VALIDATION_ERROR",
  );
}

/**
 * Register DexScreener analytics tools. All read-only; fail-soft on upstream issues.
 */
export function registerDexScreenerTools(
  server: McpServer,
  config: AppConfig,
): void {
  registerTool(server, config, {
    name: "dexscreener_search",
    description:
      "Search DexScreener pairs/tokens — **discovery-only** (defaults PulseChain-only). " +
      "Upstream may return empty or spoof-dominated sets; always read catalog_coverage and " +
      "recommended_address_followups (token and/or known major pair → dexscreener_pair). " +
      "Never invent pairs from guidance. Catalogued addresses rank ahead of same-ticker unknowns; " +
      "search_flags annotate spoofs (no invented origin). " +
      "For identity prefer dexscreener_token_pairs / dexscreener_pair / get_token_info with a verified 0x. " +
      "For price/size prefer get_token_price or address DexScreener. Fail-soft on rate limits." +
      CHAIN_NOTE,
    category: "analytics",
    inputSchema: {
      query: z
        .string()
        .min(1)
        .max(200)
        .describe("Search text: symbol, name, or 0x address (symbol is discovery-only)"),
      chain: dexChainField,
      chainId: chainIdSchema.optional(),
      pulsechainOnly: z
        .boolean()
        .default(true)
        .describe("When true (default), keep only pairs on the selected chain"),
    },
    handler: async (args, cfg) => {
      const result = await searchDexScreenerPairs(cfg, String(args.query), {
        chainId: resolveDexScreenerChainId(args),
        pulsechainOnly: args.pulsechainOnly !== false,
      });
      return ok(result);
    },
  });

  registerTool(server, config, {
    name: "dexscreener_pair",
    description:
      "Get a single DexScreener pair by pair address. chainId defaults to pulsechain. " +
      "Returns price, liquidity, volume, and origin labels on known tokens." +
      CHAIN_NOTE,
    category: "analytics",
    inputSchema: {
      pairAddress: addressSchema.describe("LP / pair contract address"),
      chain: dexChainField,
      chainId: chainIdSchema.optional(),
    },
    handler: async (args, cfg) => {
      const result = await getDexScreenerPair(cfg, String(args.pairAddress), {
        chainId: resolveDexScreenerChainId(args),
      });
      return ok(result);
    },
  });

  registerTool(server, config, {
    name: "dexscreener_token_pairs",
    description:
      "List DexScreener pools/pairs for a token address on PulseChain (default). " +
      "Useful market overview for PLSX, HEX, bridged DAI, etc. Origin labels attached when known." +
      CHAIN_NOTE,
    category: "analytics",
    inputSchema: {
      tokenAddress: addressSchema.describe("PRC-20 token contract address"),
      chain: dexChainField,
      chainId: chainIdSchema.optional(),
    },
    handler: async (args, cfg) => {
      const result = await getDexScreenerTokenPairs(
        cfg,
        String(args.tokenAddress),
        { chainId: resolveDexScreenerChainId(args) },
      );
      return ok(result);
    },
  });

  registerTool(server, config, {
    name: "dexscreener_tokens",
    description:
      "Get DexScreener pairs for one or more token addresses (comma-separated or array, max 30). " +
      "chainId defaults to pulsechain. Optional includeOrders=true also reads public orders for at most the first 5 addresses. " +
      "Omit includeOrders or pass false and the result stays tokens and pairs only. A failed order read does not drop pairs." +
      CHAIN_NOTE,
    category: "analytics",
    inputSchema: {
      tokenAddresses: z
        .union([
          z.array(addressSchema).min(1).max(30),
          z.string().min(42),
        ])
        .describe("Token address(es): array or comma-separated 0x strings"),
      chain: dexChainField,
      chainId: chainIdSchema.optional(),
      includeOrders: z
        .boolean()
        .optional()
        .describe(
          "When true, also read GET /orders/v1 for at most the first 5 token addresses. Omit or false returns tokens and pairs only.",
        ),
    },
    handler: async (args, cfg) => {
      let tokens: string[];
      const raw = args.tokenAddresses;
      if (Array.isArray(raw)) {
        tokens = raw.map(String);
      } else {
        tokens = String(raw)
          .split(/[,\s]+/)
          .map((s) => s.trim())
          .filter(Boolean);
      }
      const result = await getDexScreenerTokens(cfg, tokens, {
        chainId: resolveDexScreenerChainId(args),
        includeOrders: args.includeOrders === true,
      });
      return ok(result);
    },
  });

  registerTool(server, config, {
    name: "dexscreener_boosts_latest",
    description:
      "Latest DexScreener token boosts (promoted tokens). Defaults to PulseChain-only. " +
      "Optional ranking=top reads /token-boosts/top/v1. Omit ranking or pass latest and the call stays /token-boosts/latest/v1 with the same shape as before. " +
      "Optional market-intel signal; not a recommendation. Fail-soft on upstream errors." +
      CHAIN_NOTE,
    category: "analytics",
    inputSchema: {
      chain: dexChainField,
      chainId: chainIdSchema.optional(),
      pulsechainOnly: z.boolean().default(true),
      ranking: z
        .enum(["latest", "top"])
        .optional()
        .describe(
          "Boost list. Omit or latest uses /token-boosts/latest/v1. top uses /token-boosts/top/v1. Chain filtering is unchanged.",
        ),
    },
    handler: async (args, cfg) => {
      const result = await getDexScreenerBoostsLatest(cfg, {
        chainId: resolveDexScreenerChainId(args),
        pulsechainOnly: args.pulsechainOnly !== false,
        ...(args.ranking === "top" ? { ranking: "top" as const } : {}),
      });
      return ok(result);
    },
  });

  registerTool(server, config, {
    name: "dexscreener_profiles_latest",
    description:
      "Latest DexScreener token profiles. Defaults to PulseChain-only. " +
      "Optional feed=community_takeovers or feed=ads reads those public feeds. Omit feed or pass profiles and the result stays { profiles }. " +
      "Fail-soft on upstream errors." +
      CHAIN_NOTE,
    category: "analytics",
    inputSchema: {
      chain: dexChainField,
      chainId: chainIdSchema.optional(),
      pulsechainOnly: z.boolean().default(true),
      feed: z
        .enum(["profiles", "community_takeovers", "ads"])
        .optional()
        .describe(
          "Profile feed. Omit or profiles uses /token-profiles/latest/v1 and returns { profiles }. community_takeovers and ads use those public feeds. Chain filtering is unchanged.",
        ),
    },
    handler: async (args, cfg) => {
      const feed =
        args.feed === "community_takeovers" || args.feed === "ads"
          ? args.feed
          : undefined;
      const result = await getDexScreenerProfilesLatest(cfg, {
        chainId: resolveDexScreenerChainId(args),
        pulsechainOnly: args.pulsechainOnly !== false,
        ...(feed ? { feed } : {}),
      });
      return ok(result);
    },
  });
}
