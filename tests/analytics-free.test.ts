import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";
import type { AppConfig } from "../src/types.js";
import { TOKEN_QUERY, TOP_TOKENS_QUERY, BUNDLE_QUERY } from "../src/data/subgraph.js";
import { buildExplorerUrl } from "../src/data/explorer.js";

const baseConfig: AppConfig = {
  rpcUrl: "https://rpc.pulsechain.com",
  rpcUrls: ["https://rpc.pulsechain.com"],
  network: "mainnet",
  explorerApi: "https://api.scan.pulsechain.com/api",
  pulseXSubgraphV1: "https://example.com/v1",
  pulseXSubgraphV2: "https://example.com/v2",
  agentWalletEnabled: false,
  agentWalletMasterKey: undefined,
  agentWalletDir: "./data/wallets",
  agentWalletMultiprocStrict: false,
  httpTransportPort: undefined,
  logLevel: "info",
  httpTimeoutMs: 5000,
};

describe("subgraph query shapes (PulseX schema)", () => {
  it("TOKEN_QUERY uses derivedUSD / totalTransactions (not derivedETH/txCount)", () => {
    expect(TOKEN_QUERY).toContain("derivedUSD");
    expect(TOKEN_QUERY).toContain("derivedPLS");
    expect(TOKEN_QUERY).toContain("totalTransactions");
    expect(TOKEN_QUERY).not.toContain("derivedETH");
    expect(TOKEN_QUERY).not.toMatch(/\btxCount\b/);
  });

  it("TOP_TOKENS and BUNDLE match PulseX field names", () => {
    expect(TOP_TOKENS_QUERY).toContain("derivedUSD");
    expect(BUNDLE_QUERY).toContain("plsPrice");
  });
});

describe("get_token_price handler (mocked subgraph)", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("returns price envelope from mocked GraphQL", async () => {
    const tokenId = "0x95b303987a60c71504d99aa1b13b4da07b0790ab";

    const payload = {
      data: {
        token: {
          id: tokenId,
          symbol: "PLSX",
          name: "PulseX",
          decimals: "18",
          totalSupply: "1000000000000000000000",
          tradeVolume: "0",
          tradeVolumeUSD: "1000",
          untrackedVolumeUSD: "0",
          totalTransactions: "10",
          totalLiquidity: "5000",
          derivedPLS: "0.8",
          derivedUSD: "0.00001",
        },
        tokenDayDatas: [
          {
            id: "1",
            date: 1_700_000_000,
            priceUSD: "0.00001",
            totalLiquidityToken: "5000",
            totalLiquidityUSD: "50",
            totalLiquidityPLS: "10000",
            dailyVolumeToken: "100",
            dailyVolumePLS: "80",
            dailyVolumeUSD: "1",
            dailyTxns: "5",
          },
          {
            id: "2",
            date: 1_699_913_600,
            priceUSD: "0.000009",
            totalLiquidityToken: "5000",
            totalLiquidityUSD: "45",
            totalLiquidityPLS: "10000",
            dailyVolumeToken: "90",
            dailyVolumePLS: "70",
            dailyVolumeUSD: "0.9",
            dailyTxns: "4",
          },
        ],
        bundle: { id: "1", plsPrice: "0.0000125" },
      },
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("example.com")) {
          return {
            ok: true,
            status: 200,
            headers: new Headers({ "content-type": "application/json" }),
            json: async () => payload,
            text: async () => JSON.stringify(payload),
          };
        }
        return {
          ok: false,
          status: 404,
          headers: new Headers(),
          json: async () => ({}),
          text: async () => "",
        };
      }),
    );

    const { fetchToken, fetchTokenDayData, fetchBundle } = await import(
      "../src/data/subgraph.js"
    );

    // graphql-request uses fetch with the document; our mock returns full data blob
    // so each request gets the same fixture — enough for unit integration of parsers.
    const token = await fetchToken(baseConfig, tokenId, "v2");
    expect(token.token?.symbol).toBe("PLSX");
    expect(token.token?.derivedUSD).toBe("0.00001");

    const days = await fetchTokenDayData(baseConfig, tokenId, 3, "v2");
    expect(days.tokenDayDatas.length).toBeGreaterThan(0);

    const bundle = await fetchBundle(baseConfig, "v2");
    expect(bundle.bundle?.plsPrice).toBe("0.0000125");
  });
});

describe("get_token_safety helpers with mocked explorer", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("buildExplorerUrl includes contract getsourcecode params", () => {
    const url = buildExplorerUrl(baseConfig.explorerApi, {
      module: "contract",
      action: "getsourcecode",
      address: "0x95b303987a60c71504d99aa1b13b4da07b0790ab",
    });
    expect(url).toContain("module=contract");
    expect(url).toContain("action=getsourcecode");
  });

  it("getContractSourceCode returns array on status 1", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          status: "1",
          message: "OK",
          result: [
            {
              SourceCode: "contract Foo {}",
              ABI: '[{"name":"owner"}]',
              ContractName: "Foo",
            },
          ],
        }),
      })),
    );

    const { getContractSourceCode } = await import("../src/data/explorer.js");
    const src = await getContractSourceCode(
      baseConfig,
      "0x95b303987a60c71504d99aa1b13b4da07b0790ab",
    );
    expect(src[0]?.ContractName).toBe("Foo");
    expect(src[0]?.SourceCode).toContain("Foo");
  });

  it("getTokenHolders uses BlockScout v2 path", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      expect(url).toContain("/api/v2/tokens/");
      expect(url).toContain("/holders");
      return {
        ok: true,
        json: async () => ({
          items: [
            {
              address: {
                hash: "0x1111111111111111111111111111111111111111",
                is_contract: false,
              },
              value: "1000000000000000000",
              token: {
                total_supply: "10000000000000000000",
                decimals: "18",
              },
            },
          ],
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const { getTokenHolders } = await import("../src/data/explorer.js");
    const res = await getTokenHolders(
      baseConfig,
      "0x95b303987a60c71504d99aa1b13b4da07b0790ab",
      { limit: 10 },
    );
    expect(res.items).toHaveLength(1);
    expect(res.items[0]?.value).toBe("1000000000000000000");
  });
});

describe("registerAnalyticsTools exports free-tier names", () => {
  it("registers get_* free tools on a mock server", async () => {
    const registered: string[] = [];
    const server = {
      registerTool: (
        name: string,
        _config?: unknown,
        _cb?: unknown,
      ) => {
        registered.push(name);
      },
    };

    const { registerAnalyticsTools } = await import(
      "../src/tools/analytics/index.js"
    );
    const { resetToolRegistry, getRegisteredTools } = await import(
      "../src/tools/define.js"
    );
    resetToolRegistry();
    registerAnalyticsTools(server as never, baseConfig);

    const free = [
      "get_token_price",
      "get_token_info",
      "get_token_history",
      "get_top_tokens",
      "get_top_pairs",
      "get_market_overview",
      "get_token_safety",
      "get_token_liquidity",
      "get_honeypots",
      "get_bridge_stats",
      "get_holder_leagues",
    ];
    for (const name of free) {
      expect(registered).toContain(name);
    }
    const meta = getRegisteredTools();
    expect(meta.filter((t) => t.category === "analytics").length).toBeGreaterThanOrEqual(
      free.length,
    );
  }, 10_000);
});

type McpHandler = (args?: Record<string, unknown>) => Promise<{
  content: Array<{ type: string; text: string }>;
  isError?: boolean;
}>;

function captureToolHandlers(): {
  handlers: Map<string, McpHandler>;
  server: { registerTool: (...args: unknown[]) => void };
} {
  const handlers = new Map<string, McpHandler>();
  return {
    handlers,
    server: {
      registerTool: (name: unknown, ...rest: unknown[]) => {
        const cb = rest[rest.length - 1];
        if (typeof name === "string" && typeof cb === "function") {
          handlers.set(name, cb as McpHandler);
        }
      },
    },
  };
}

function parseToolJson(res: {
  content: Array<{ type: string; text: string }>;
}): { ok: boolean; data?: Record<string, unknown>; error?: string } {
  return JSON.parse(res.content[0]!.text) as {
    ok: boolean;
    data?: Record<string, unknown>;
    error?: string;
  };
}

function bodyOkFalse(res: {
  content: Array<{ type: string; text: string }>;
}): boolean {
  try {
    const body = parseToolJson(res);
    return body.ok === false;
  } catch {
    return true;
  }
}

describe("analytics tools parse mocked GraphQL", () => {
  const tokenId = "0x95b303987a60c71504d99aa1b13b4da07b0790ab";

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  function stubGraphQl(payloadForBody: (body: string) => unknown) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        // Explorer / non-subgraph → soft fail so tools can still use subgraph
        if (!url.includes("example.com")) {
          return {
            ok: false,
            status: 404,
            headers: new Headers(),
            json: async () => ({}),
            text: async () => "",
          };
        }
        const body =
          typeof init?.body === "string"
            ? init.body
            : init?.body
              ? String(init.body)
              : "";
        const payload = payloadForBody(body);
        return {
          ok: true,
          status: 200,
          headers: new Headers({ "content-type": "application/json" }),
          json: async () => payload,
          text: async () => JSON.stringify(payload),
        };
      }),
    );
  }

  it("get_token_price returns price envelope from mocked GraphQL", async () => {
    stubGraphQl(() => ({
      data: {
        token: {
          id: tokenId,
          symbol: "PLSX",
          name: "PulseX",
          decimals: "18",
          totalSupply: "1000000000000000000000",
          tradeVolume: "0",
          tradeVolumeUSD: "1000",
          untrackedVolumeUSD: "0",
          totalTransactions: "10",
          totalLiquidity: "5000",
          derivedPLS: "0.8",
          derivedUSD: "0.00001",
        },
        tokenDayDatas: [
          {
            id: "1",
            date: 1_700_000_000,
            priceUSD: "0.00001",
            totalLiquidityToken: "5000",
            totalLiquidityUSD: "50",
            totalLiquidityPLS: "10000",
            dailyVolumeToken: "100",
            dailyVolumePLS: "80",
            dailyVolumeUSD: "1",
            dailyTxns: "5",
          },
          {
            id: "2",
            date: 1_699_913_600,
            priceUSD: "0.000009",
            totalLiquidityToken: "5000",
            totalLiquidityUSD: "45",
            totalLiquidityPLS: "10000",
            dailyVolumeToken: "90",
            dailyVolumePLS: "70",
            dailyVolumeUSD: "0.9",
            dailyTxns: "4",
          },
        ],
        bundle: { id: "1", plsPrice: "0.0000125" },
      },
    }));

    const { handlers, server } = captureToolHandlers();
    const { registerFreeTierAnalyticsTools } = await import(
      "../src/tools/analytics/freeTier.js"
    );
    const { resetToolRegistry } = await import("../src/tools/define.js");
    resetToolRegistry();
    registerFreeTierAnalyticsTools(server as never, baseConfig);

    const res = await handlers.get("get_token_price")!({
      address: "0x95B303987A60C71504D99Aa1b13B4DA07b0790ab",
      version: "v2",
    });
    expect(res.isError).toBeFalsy();
    const body = parseToolJson(res);
    expect(body.ok).toBe(true);
    expect(body.data?.symbol).toBe("PLSX");
    expect(body.data?.price_usd).toBe(0.00001);
    expect(body.data?.price_pls).toBe(0.8);
    expect(body.data?.pls_usd).toBe(0.0000125);
    expect(body.data?.price_change_24h).toBeCloseTo(
      ((0.00001 - 0.000009) / 0.000009) * 100,
      5,
    );
    expect(body.data?.subgraph).toBe("v2");
  });

  it("get_token_info parses token + pairs GraphQL", async () => {
    const pair = {
      id: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      token0: {
        id: tokenId,
        symbol: "PLSX",
        name: "PulseX",
        decimals: "18",
        derivedUSD: "0.00001",
      },
      token1: {
        id: "0xa1077a294dde1b09bb078844df40758a5d0f9a27",
        symbol: "WPLS",
        name: "Wrapped PLS",
        decimals: "18",
        derivedUSD: "0.0000125",
      },
      reserve0: "1000",
      reserve1: "2000",
      reserveUSD: "100",
      volumeUSD: "50",
      totalTransactions: "9",
      token0Price: "1",
      token1Price: "2",
    };

    stubGraphQl((body) => {
      if (body.includes("TopTokens") || body.includes("tokens(")) {
        return { data: { tokens: [] } };
      }
      if (body.includes("pairs(") || body.includes("PairsToken")) {
        return { data: { pairs: [pair] } };
      }
      return {
        data: {
          token: {
            id: tokenId,
            symbol: "PLSX",
            name: "PulseX",
            decimals: "18",
            totalSupply: "1000000000000000000000",
            tradeVolume: "0",
            tradeVolumeUSD: "999",
            untrackedVolumeUSD: "0",
            totalTransactions: "42",
            totalLiquidity: "5000",
            derivedPLS: "0.8",
            derivedUSD: "0.00001",
          },
        },
      };
    });

    const { handlers, server } = captureToolHandlers();
    const { registerFreeTierAnalyticsTools } = await import(
      "../src/tools/analytics/freeTier.js"
    );
    const { resetToolRegistry } = await import("../src/tools/define.js");
    resetToolRegistry();
    registerFreeTierAnalyticsTools(server as never, baseConfig);

    const res = await handlers.get("get_token_info")!({
      address: "0x95B303987A60C71504D99Aa1b13B4DA07b0790ab",
      version: "v2",
    });
    const body = parseToolJson(res);
    expect(body.ok).toBe(true);
    expect(body.data?.symbol).toBe("PLSX");
    expect(body.data?.name).toBe("PulseX");
    expect(body.data?.decimals).toBe(18);
    expect(body.data?.trade_volume_usd).toBe(999);
    expect(Array.isArray(body.data?.pairs)).toBe(true);
    expect((body.data?.pairs as unknown[]).length).toBeGreaterThan(0);
    expect(body.data?.links).toBeTruthy();
    // Nested pair sides: catalogued WPLS gets display_symbol/origin; never invent unknowns
    const nested = (body.data?.pairs as Array<Record<string, unknown>>)[0];
    expect(nested.token1_display_symbol).toMatch(/WPLS/i);
    expect(nested.token1_origin).toBeTruthy();
  });

  it("get_token_info soft-fails when subgraph token GraphQL errors but catalog knows address", async () => {
    const eusdc = "0x15D38573d2feeb82e7ad5187aB8c1D52810B1f07";
    stubGraphQl(() => {
      // Force token + pairs queries to fail so only catalog identity remains
      throw new Error("database unavailable");
    });

    const { handlers, server } = captureToolHandlers();
    const { registerFreeTierAnalyticsTools } = await import(
      "../src/tools/analytics/freeTier.js"
    );
    const { resetToolRegistry } = await import("../src/tools/define.js");
    resetToolRegistry();
    registerFreeTierAnalyticsTools(server as never, baseConfig);

    const res = await handlers.get("get_token_info")!({
      address: eusdc,
      version: "v2",
    });
    const body = parseToolJson(res);
    expect(body.ok).toBe(true);
    expect(body.data?.display_symbol).toBe("eUSDC");
    expect(body.data?.token_origin).toBe("bridged");
    expect(body.data?.partial).toBe(true);
    expect(body.data?.token_origin).toBeTruthy();
    // Must not invent origin keys beyond catalog for this known address
    expect(body.data?.display_symbol).not.toBe("USDC"); // display prefers eUSDC
  });

  it("get_token_info still hard-fails for unknown address when all sources fail", async () => {
    const unknown = "0x1111111111111111111111111111111111111111";
    stubGraphQl(() => {
      throw new Error("database unavailable");
    });

    const { handlers, server } = captureToolHandlers();
    const { registerFreeTierAnalyticsTools } = await import(
      "../src/tools/analytics/freeTier.js"
    );
    const { resetToolRegistry } = await import("../src/tools/define.js");
    resetToolRegistry();
    registerFreeTierAnalyticsTools(server as never, baseConfig);

    const res = await handlers.get("get_token_info")!({
      address: unknown,
      version: "v2",
    });
    // Tool surface may set isError; body.ok false is the shipped error envelope
    expect(res.isError === true || bodyOkFalse(res)).toBe(true);
  });

  it("get_top_tokens maps tradeVolumeUSD / derivedUSD fields", async () => {
    stubGraphQl(() => ({
      data: {
        tokens: [
          {
            id: tokenId,
            symbol: "PLSX",
            name: "PulseX",
            decimals: "18",
            tradeVolumeUSD: "12345.6",
            totalLiquidity: "1000",
            totalTransactions: "77",
            derivedPLS: "0.5",
            derivedUSD: "0.00002",
          },
          {
            id: "0x2b591e99afe9f32eaa6214f7b7629768c40eeb39",
            symbol: "HEX",
            name: "HEX",
            decimals: "8",
            tradeVolumeUSD: "999",
            totalLiquidity: "500",
            totalTransactions: "10",
            derivedPLS: "1",
            derivedUSD: "0.01",
          },
        ],
      },
    }));

    const { handlers, server } = captureToolHandlers();
    const { registerFreeTierAnalyticsTools } = await import(
      "../src/tools/analytics/freeTier.js"
    );
    const { resetToolRegistry } = await import("../src/tools/define.js");
    resetToolRegistry();
    registerFreeTierAnalyticsTools(server as never, baseConfig);

    const res = await handlers.get("get_top_tokens")!({
      sort_by: "volume",
      limit: 10,
      version: "v2",
    });
    const body = parseToolJson(res);
    expect(body.ok).toBe(true);
    expect(body.data?.sort_by).toBe("volume");
    const tokens = body.data?.tokens as Array<Record<string, unknown>>;
    expect(tokens).toHaveLength(2);
    expect(tokens[0]!.symbol).toBe("PLSX");
    expect(tokens[0]!.price_usd).toBe(0.00002);
    expect(tokens[0]!.volume_usd_cumulative).toBe(12345.6);
    expect(tokens[0]!.tx_count).toBe(77);
    // Catalogued addresses get origin / display_symbol; raw symbol stays subgraph ticker
    expect(tokens[0]!.display_symbol).toBeTruthy();
    expect(tokens[0]!.token_origin).toBeTruthy();
    expect(tokens[1]!.symbol).toBe("HEX");
    expect(tokens[1]!.display_symbol).toMatch(/pHEX|HEX/i);
    expect(tokens[1]!.token_origin).toBeTruthy();
    expect(String(body.data?.note ?? "")).toMatch(/display_symbol|catalog/i);
  });

  it("get_top_pairs attaches catalog side labels and non-USD price note", async () => {
    const { HEX_ADDRESS, FORK_DAI_ADDRESS, WPLS_ADDRESS } = await import(
      "../src/constants.js"
    );
    stubGraphQl(() => ({
      data: {
        pairs: [
          {
            id: "0xpairhex",
            reserveUSD: "1000000",
            volumeUSD: "500000",
            totalTransactions: "100",
            reserve0: "1",
            reserve1: "2",
            token0Price: "0.5",
            token1Price: "2",
            token0: { id: HEX_ADDRESS, symbol: "HEX" },
            token1: { id: WPLS_ADDRESS, symbol: "WPLS" },
          },
          {
            id: "0xpairpdai",
            reserveUSD: "200000",
            volumeUSD: "10000",
            totalTransactions: "10",
            reserve0: "1",
            reserve1: "1",
            token0Price: "1",
            token1Price: "1",
            token0: { id: FORK_DAI_ADDRESS, symbol: "DAI" },
            token1: {
              id: "0x00000000000000000000000000000000000000cc",
              symbol: "UNK",
            },
          },
        ],
      },
    }));

    const { handlers, server } = captureToolHandlers();
    const { registerFreeTierAnalyticsTools } = await import(
      "../src/tools/analytics/freeTier.js"
    );
    const { resetToolRegistry } = await import("../src/tools/define.js");
    resetToolRegistry();
    registerFreeTierAnalyticsTools(server as never, baseConfig);

    const res = await handlers.get("get_top_pairs")!({
      sort_by: "volume",
      limit: 10,
      version: "v2",
    });
    const body = parseToolJson(res);
    expect(body.ok).toBe(true);
    const pairs = body.data?.pairs as Array<Record<string, unknown>>;
    expect(pairs.length).toBeGreaterThanOrEqual(2);

    const hexPair = pairs.find((p) => p.pair_address === "0xpairhex")!;
    expect(hexPair.token0_display_symbol).toMatch(/pHEX|HEX/i);
    expect(hexPair.token0_origin).toBeTruthy();
    expect(hexPair.token0_price).toBe(0.5); // pair-relative, not asserted as USD

    const pdaiPair = pairs.find((p) => p.pair_address === "0xpairpdai")!;
    expect(pdaiPair.token0_display_symbol).toMatch(/pDAI|DAI/i);
    expect(pdaiPair.token0_origin).toBeTruthy();
    // Unknown UNK side: no invented labels
    expect(pdaiPair.token1_display_symbol).toBeUndefined();
    expect(pdaiPair.token1_origin).toBeUndefined();

    expect(String(body.data?.price_fields_note ?? body.data?.note ?? "")).toMatch(
      /not usd|pair-relative/i,
    );
  });

  it("get_top_pairs chain=pulsechain stays on the PulseX subgraph", async () => {
    const { HEX_ADDRESS, WPLS_ADDRESS } = await import("../src/constants.js");
    stubGraphQl(() => ({
      data: {
        pairs: [
          {
            id: "0xpairhex",
            reserveUSD: "1000000",
            volumeUSD: "500000",
            totalTransactions: "100",
            reserve0: "1",
            reserve1: "2",
            token0Price: "0.5",
            token1Price: "2",
            token0: { id: HEX_ADDRESS, symbol: "HEX" },
            token1: { id: WPLS_ADDRESS, symbol: "WPLS" },
          },
        ],
      },
    }));

    const { handlers, server } = captureToolHandlers();
    const { registerFreeTierAnalyticsTools } = await import(
      "../src/tools/analytics/freeTier.js"
    );
    const { resetToolRegistry } = await import("../src/tools/define.js");
    resetToolRegistry();
    registerFreeTierAnalyticsTools(server as never, baseConfig);

    const res = await handlers.get("get_top_pairs")!({
      sort_by: "volume",
      limit: 10,
      version: "v2",
      chain: "pulsechain",
    });
    const body = parseToolJson(res);
    expect(body.ok).toBe(true);
    expect(body.data?.source).toBe("PulseX subgraph");
    expect(body.data?.chain).toBeUndefined();
    const pairs = body.data?.pairs as Array<Record<string, unknown>>;
    expect(pairs[0]?.token0_display_symbol).toMatch(/pHEX|HEX/i);
  });
});

describe("ethereum WETH rankings", () => {
  const cfg = { httpTimeoutMs: 5_000 };

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  function wethPair(
    pairAddress: string,
    token: { address: string; symbol: string; name: string },
    fields: Record<string, unknown> = {},
  ) {
    return {
      chainId: "ethereum",
      dexId: "uniswap",
      url: `https://dexscreener.com/ethereum/${pairAddress}`,
      pairAddress,
      baseToken: token,
      quoteToken: {
        address: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
        name: "Wrapped Ether",
        symbol: "WETH",
      },
      ...fields,
    };
  }

  it("omits a missing DexScreener metric instead of scoring it as zero", async () => {
    const {
      FORK_WETH_ADDRESS,
      HEX_ADDRESS,
      FORK_DAI_ADDRESS,
      FORK_USDT_ADDRESS,
      PWBTC_ADDRESS,
      USDC_FROM_ETH_ADDRESS,
    } = await import("../src/constants.js");
    const { ETHEREUM_USDC_ADDRESS } = await import("../src/data/researchChain.js");
    const { resetDexScreenerSpacing } = await import("../src/data/dexscreener.js");
    resetDexScreenerSpacing();

    const withVolume = wethPair(
      "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      {
        address: "0x1111111111111111111111111111111111111111",
        symbol: "FOO",
        name: "Foo",
      },
      {
        priceUsd: "1.25",
        volume: { h24: 50 },
        liquidity: { usd: 4000 },
        txns: { h24: { buys: 1, sells: 2 } },
      },
    );
    const missingVolume = wethPair(
      "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      {
        address: "0x2222222222222222222222222222222222222222",
        symbol: "BAR",
        name: "Bar",
      },
      {
        priceUsd: null,
        liquidity: { usd: 9_000 },
        txns: { h24: { buys: 4 } },
      },
    );
    const secondFoo = wethPair(
      "0xcccccccccccccccccccccccccccccccccccccccc",
      {
        address: "0x1111111111111111111111111111111111111111",
        symbol: "FOO",
        name: "Foo",
      },
      { volume: { h24: 25 }, liquidity: { usd: 100 } },
    );
    const dust = wethPair(
      "0xdddddddddddddddddddddddddddddddddddddddd",
      {
        address: "0x3333333333333333333333333333333333333333",
        symbol: "DUST",
        name: "Dust",
      },
      { volume: { h24: 20_000 }, liquidity: { usd: 500 }, priceUsd: "0.1" },
    );
    const tiny = wethPair(
      "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
      {
        address: "0x4444444444444444444444444444444444444444",
        symbol: "TINY",
        name: "Tiny",
      },
      { volume: { h24: 0 }, liquidity: { usd: 50 } },
    );
    const quiet = wethPair(
      "0xffffffffffffffffffffffffffffffffffffffff",
      {
        address: "0x5555555555555555555555555555555555555555",
        symbol: "QUIET",
        name: "Quiet",
      },
      { volume: { h24: 100 }, liquidity: { usd: 500 } },
    );
    const boundary = wethPair(
      "0xabababababababababababababababababababab",
      {
        address: "0x6666666666666666666666666666666666666666",
        symbol: "EDGE",
        name: "Edge",
      },
      { volume: { h24: 10_000 }, liquidity: { usd: 1_000 } },
    );
    const missingLiq = wethPair(
      "0xcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd",
      {
        address: "0x7777777777777777777777777777777777777777",
        symbol: "NOLIQ",
        name: "No Liquidity",
      },
      { volume: { h24: 99_999 } },
    );
    const eusdc = wethPair(
      "0x1212121212121212121212121212121212121212",
      {
        address: USDC_FROM_ETH_ADDRESS,
        symbol: "USDC",
        name: "Bridged-looking",
      },
      { volume: { h24: 1 }, liquidity: { usd: 10 } },
    );
    const originals = [
      [HEX_ADDRESS, "HEX"],
      [FORK_DAI_ADDRESS, "DAI"],
      [FORK_USDT_ADDRESS, "USDT"],
      [PWBTC_ADDRESS, "WBTC"],
      [ETHEREUM_USDC_ADDRESS, "USDC"],
      [FORK_WETH_ADDRESS, "WETH"],
    ] as const;
    const corePairs = originals.map(([address, symbol], index) =>
      wethPair(
        `0x${(index + 1).toString(16).padStart(40, "9")}`,
        { address, symbol, name: symbol },
        { volume: { h24: 50_000 }, liquidity: { usd: 10 } },
      ),
    );

    const pairs = [
      withVolume,
      missingVolume,
      secondFoo,
      dust,
      tiny,
      quiet,
      boundary,
      missingLiq,
      eusdc,
      ...corePairs,
    ];
    const fetchImpl = vi.fn(async (url: string) => {
      expect(String(url)).toContain("/token-pairs/v1/ethereum/");
      expect(String(url).toLowerCase()).toContain(FORK_WETH_ADDRESS.toLowerCase());
      expect(String(url)).not.toContain("pulsechain");
      return new Response(JSON.stringify(pairs), { status: 200 });
    });

    const { ethereumTopPairs, ethereumTopTokens, ethereumHoneypots } =
      await import("../src/tools/analytics/ethereumRankings.js");
    const opts = { fetchImpl: fetchImpl as unknown as typeof fetch, skipSpacing: true };

    const ranked = await ethereumTopPairs(cfg, { sort_by: "volume", limit: 20 }, opts);
    expect(ranked.chain).toBe("ethereum");
    expect(ranked.chainId).toBe(1);
    expect(ranked.researchOnly).toBe(true);
    expect(ranked.signing).toBe(false);
    expect(ranked.source).toBe("dexscreener");
    expect(ranked.source_error).toBeNull();
    expect(ranked.anchor_address).toBe(FORK_WETH_ADDRESS);
    expect(ranked.rankingKind).toBe("heuristic_directional");
    expect(ranked.settlementGrade).toBe(false);
    expect(ranked.note).toMatch(/Ethereum WETH/);
    expect(ranked.note).toMatch(/not PulseX/);
    expect(ranked.note).toMatch(/state-fork/);
    expect(ranked.note).toMatch(/bridged WETH/);
    const addresses = ranked.pairs.map((pair) => pair.pair_address);
    expect(addresses).toContain(withVolume.pairAddress);
    expect(addresses).not.toContain(missingVolume.pairAddress);
    const foo = ranked.pairs.find((pair) => pair.pair_address === withVolume.pairAddress)!;
    expect(foo.volume_usd_h24).toBe(50);
    expect(foo.price_usd).toBe(1.25);
    expect(foo).not.toHaveProperty("token0_price");
    expect(foo).not.toHaveProperty("token1_price");
    expect(Object.keys(foo.quote_token).sort()).toEqual(["address", "name", "symbol"]);
    expect(JSON.stringify(ranked.pairs)).not.toMatch(/token_origin|display_symbol|"origin"/);
    expect(JSON.stringify(ranked)).not.toMatch(/volume_usd_cumulative/);

    const byLiquidity = await ethereumTopPairs(
      cfg,
      { sort_by: "liquidity", limit: 20 },
      opts,
    );
    const liqAddresses = byLiquidity.pairs.map((pair) => pair.pair_address);
    expect(liqAddresses).toContain(missingVolume.pairAddress);
    expect(liqAddresses).not.toContain(missingLiq.pairAddress);
    const noVolumeRow = byLiquidity.pairs.find(
      (pair) => pair.pair_address === missingVolume.pairAddress,
    )!;
    expect(noVolumeRow.liquidity_usd).toBe(9_000);
    expect(noVolumeRow).not.toHaveProperty("volume_usd_h24");
    expect(noVolumeRow).not.toHaveProperty("price_usd");

    const byTx = await ethereumTopPairs(cfg, { sort_by: "tx_count", limit: 20 }, opts);
    expect(byTx.pairs.map((pair) => pair.pair_address)).not.toContain(
      missingVolume.pairAddress,
    );
    expect(
      byTx.pairs.find((pair) => pair.pair_address === withVolume.pairAddress)
        ?.tx_count_h24,
    ).toBe(3);

    const tokens = await ethereumTopTokens(cfg, { sort_by: "volume", limit: 20 }, opts);
    expect(tokens.source_error).toBeNull();
    expect(tokens.signing).toBe(false);
    expect(tokens.note).toMatch(/Not a full-market ranking/);
    expect(tokens.note).toMatch(/not PulseX/);
    const fooToken = tokens.tokens.find((token) => token.symbol === "FOO")!;
    expect(fooToken.volume_usd_h24).toBe(75);
    expect(fooToken.pair_count).toBe(2);
    expect(fooToken).not.toHaveProperty("volume_usd_cumulative");
    expect(fooToken).not.toHaveProperty("liquidity_usd");
    expect(tokens.tokens.some((token) => token.symbol === "BAR")).toBe(false);
    expect(
      tokens.tokens.some(
        (token) => token.address === FORK_WETH_ADDRESS.toLowerCase(),
      ),
    ).toBe(false);
    expect(JSON.stringify(tokens.tokens)).not.toMatch(/token_origin|display_symbol/);

    const honeypots = await ethereumHoneypots(cfg, { limit: 20 }, opts);
    expect(honeypots.confidence).toBe("low");
    expect(honeypots.method).toBe("DexScreener WETH-pool screen");
    expect(honeypots.disclaimer).toMatch(/not a confirmed honeypot/i);
    expect(honeypots.scoreKind).toBe("heuristic_directional");
    expect(honeypots.settlementGrade).toBe(false);
    expect(honeypots.signing).toBe(false);
    const flagged = new Set(honeypots.honeypots.map((row) => row.symbol));
    expect(flagged.has("DUST")).toBe(true);
    expect(flagged.has("TINY")).toBe(true);
    expect(flagged.has("QUIET")).toBe(false);
    expect(flagged.has("EDGE")).toBe(false);
    expect(flagged.has("NOLIQ")).toBe(false);
    expect(flagged.has("HEX")).toBe(false);
    expect(flagged.has("DAI")).toBe(false);
    expect(flagged.has("USDT")).toBe(false);
    expect(flagged.has("WBTC")).toBe(false);
    expect(flagged.has("WETH")).toBe(false);
    expect(
      honeypots.honeypots.some(
        (row) => row.address === ETHEREUM_USDC_ADDRESS.toLowerCase(),
      ),
    ).toBe(false);
    expect(
      honeypots.honeypots.some(
        (row) => row.address === USDC_FROM_ETH_ADDRESS.toLowerCase(),
      ),
    ).toBe(true);
    const dustRow = honeypots.honeypots.find((row) => row.symbol === "DUST")!;
    expect(dustRow.flags).toContain("high_volume_low_liquidity");
    expect(dustRow.flags).not.toContain("dust_liquidity");
    expect(dustRow).not.toHaveProperty("volume_usd_cumulative");
    const tinyRow = honeypots.honeypots.find((row) => row.symbol === "TINY")!;
    expect(tinyRow.flags).toEqual(["dust_liquidity"]);
    expect(tinyRow.volume_usd_h24).toBe(0);
  });

  it("returns an empty list and source_error when DexScreener fails", async () => {
    const { resetDexScreenerSpacing } = await import("../src/data/dexscreener.js");
    resetDexScreenerSpacing();
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 503 }));
    const { ethereumTopPairs, ethereumTopTokens, ethereumHoneypots } =
      await import("../src/tools/analytics/ethereumRankings.js");
    const opts = { fetchImpl: fetchImpl as unknown as typeof fetch, skipSpacing: true };
    const pairs = await ethereumTopPairs(cfg, { sort_by: "volume" }, opts);
    expect(pairs.pairs).toEqual([]);
    expect(pairs.source_error).toMatch(/503/);
    expect(JSON.stringify(pairs.pairs)).not.toMatch(/0x/);
    const tokens = await ethereumTopTokens(cfg, {}, opts);
    expect(tokens.tokens).toEqual([]);
    expect(tokens.source_error).toMatch(/503/);
    const honeypots = await ethereumHoneypots(cfg, {}, opts);
    expect(honeypots.honeypots).toEqual([]);
    expect(honeypots.count).toBe(0);
    expect(honeypots.source_error).toMatch(/503/);
  });

  it("get_top_pairs chain=ethereum does not call PulseX", async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        urls.push(String(input));
        return new Response(
          JSON.stringify([
            wethPair(
              "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
              {
                address: "0x1111111111111111111111111111111111111111",
                symbol: "FOO",
                name: "Foo",
              },
              { volume: { h24: 10 }, priceUsd: "2" },
            ),
          ]),
          { status: 200 },
        );
      }),
    );
    const { handlers, server } = captureToolHandlers();
    const { registerFreeTierAnalyticsTools } = await import(
      "../src/tools/analytics/freeTier.js"
    );
    const { resetToolRegistry } = await import("../src/tools/define.js");
    const { resetDexScreenerSpacing } = await import("../src/data/dexscreener.js");
    resetDexScreenerSpacing();
    resetToolRegistry();
    registerFreeTierAnalyticsTools(server as never, baseConfig);
    const res = await handlers.get("get_top_pairs")!({
      chain: "ethereum",
      sort_by: "volume",
      limit: 5,
    });
    const body = parseToolJson(res);
    expect(body.ok).toBe(true);
    expect(body.data?.chain).toBe("ethereum");
    expect(body.data?.signing).toBe(false);
    expect(body.data?.source).toBe("dexscreener");
    const pairs = body.data?.pairs as Array<Record<string, unknown>>;
    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.volume_usd_h24).toBe(10);
    expect(pairs[0]?.price_usd).toBe(2);
    expect(urls.some((url) => url.includes("example.com"))).toBe(false);
    expect(urls.some((url) => url.includes("/token-pairs/v1/ethereum/"))).toBe(true);
    expect(urls.some((url) => url.toLowerCase().includes("0xa0b86991"))).toBe(false);
  });

  it("quotes=major adds USDC, USDT, and DAI and rejects quotes on PulseChain", async () => {
    const { ETHEREUM_USDC_ADDRESS } = await import("../src/data/researchChain.js");
    const { FORK_DAI_ADDRESS, FORK_USDT_ADDRESS, FORK_WETH_ADDRESS } = await import(
      "../src/constants.js"
    );
    const { resetDexScreenerSpacing } = await import("../src/data/dexscreener.js");
    resetDexScreenerSpacing();
    const shared = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const alt = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    const altToken = "0x9999999999999999999999999999999999999999";
    const row = (
      pairAddress: string,
      base: { address: string; symbol: string; name: string },
      quote: { address: string; symbol: string; name: string },
    ) => ({
      chainId: "ethereum",
      dexId: "uniswap",
      url: `https://dexscreener.com/ethereum/${pairAddress}`,
      pairAddress,
      baseToken: base,
      quoteToken: quote,
      volume: { h24: 40 },
      liquidity: { usd: 1000 },
      priceUsd: "1",
    });
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      const text = String(url).toLowerCase();
      urls.push(text);
      const weth = {
        address: FORK_WETH_ADDRESS,
        symbol: "WETH",
        name: "Wrapped Ether",
      };
      const usdc = {
        address: ETHEREUM_USDC_ADDRESS,
        symbol: "USDC",
        name: "USD Coin",
      };
      if (text.includes(FORK_WETH_ADDRESS.toLowerCase())) {
        return new Response(
          JSON.stringify([
            row(shared, { address: altToken, symbol: "ALT", name: "Alt" }, weth),
          ]),
          { status: 200 },
        );
      }
      if (text.includes(ETHEREUM_USDC_ADDRESS.toLowerCase())) {
        return new Response(
          JSON.stringify([
            row(shared, { address: altToken, symbol: "ALT", name: "Alt" }, weth),
            row(alt, { address: altToken, symbol: "ALT", name: "Alt" }, usdc),
          ]),
          { status: 200 },
        );
      }
      if (text.includes(FORK_USDT_ADDRESS.toLowerCase())) {
        return new Response("nope", { status: 503 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });
    const { ethereumTopPairs, ethereumTopTokens } = await import(
      "../src/tools/analytics/ethereumRankings.js"
    );
    const opts = { fetchImpl: fetchImpl as unknown as typeof fetch, skipSpacing: true };
    const ranked = await ethereumTopPairs(
      { httpTimeoutMs: 1000 },
      { quotes: "major", limit: 10 },
      opts,
    );
    expect(ranked.universe).toBe("major");
    expect(ranked.partial).toBe(true);
    expect(ranked.source_error).toMatch(/USDT/);
    expect(ranked.pairs.map((pair) => pair.pair_address)).toEqual([shared, alt]);
    expect(ranked.anchors).toEqual([
      FORK_WETH_ADDRESS,
      ETHEREUM_USDC_ADDRESS,
      FORK_USDT_ADDRESS,
      FORK_DAI_ADDRESS,
    ]);
    expect(ranked.note).toMatch(/partial/);
    const tokens = await ethereumTopTokens(
      { httpTimeoutMs: 1000 },
      { quotes: "major", limit: 10 },
      opts,
    );
    expect(tokens.tokens.some((token) => token.symbol === "ALT")).toBe(true);
    expect(
      tokens.tokens.some((token) => token.address === FORK_WETH_ADDRESS.toLowerCase()),
    ).toBe(false);
    urls.length = 0;
    resetDexScreenerSpacing();
    await ethereumTopPairs({ httpTimeoutMs: 1000 }, { limit: 5 }, opts);
    expect(urls.some((url) => url.includes(ETHEREUM_USDC_ADDRESS.toLowerCase()))).toBe(
      false,
    );
    expect(urls.some((url) => url.includes(FORK_WETH_ADDRESS.toLowerCase()))).toBe(true);

    const { handlers, server } = captureToolHandlers();
    const { registerFreeTierAnalyticsTools } = await import(
      "../src/tools/analytics/freeTier.js"
    );
    const { resetToolRegistry } = await import("../src/tools/define.js");
    resetToolRegistry();
    registerFreeTierAnalyticsTools(server as never, baseConfig);
    const rejected = await handlers.get("get_top_tokens")!({
      quotes: "major",
    });
    const body = parseToolJson(rejected);
    expect(body.ok).toBe(false);
    expect(body.error).toMatch(/quotes/);
  });

  it("quotes=extended adds WBTC and stETH and still dedupes pair addresses", async () => {
    const { ETHEREUM_USDC_ADDRESS } = await import("../src/data/researchChain.js");
    const { FORK_WETH_ADDRESS, PWBTC_ADDRESS } = await import("../src/constants.js");
    const { ETHEREUM_STETH_ADDRESS } = await import(
      "../src/tools/analytics/ethereumRankings.js"
    );
    const { resetDexScreenerSpacing } = await import("../src/data/dexscreener.js");
    resetDexScreenerSpacing();
    const shared = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const wbtcPair = "0xcccccccccccccccccccccccccccccccccccccccc";
    const stethPair = "0xdddddddddddddddddddddddddddddddddddddddd";
    const altToken = "0x9999999999999999999999999999999999999999";
    const row = (
      pairAddress: string,
      base: { address: string; symbol: string; name: string },
      quote: { address: string; symbol: string; name: string },
    ) => ({
      chainId: "ethereum",
      dexId: "uniswap",
      url: `https://dexscreener.com/ethereum/${pairAddress}`,
      pairAddress,
      baseToken: base,
      quoteToken: quote,
      volume: { h24: 40 },
      liquidity: { usd: 1000 },
      priceUsd: "1",
    });
    const fetchImpl = vi.fn(async (url: string) => {
      const text = String(url).toLowerCase();
      const weth = {
        address: FORK_WETH_ADDRESS,
        symbol: "WETH",
        name: "Wrapped Ether",
      };
      const wbtc = { address: PWBTC_ADDRESS, symbol: "WBTC", name: "Wrapped BTC" };
      const steth = {
        address: ETHEREUM_STETH_ADDRESS,
        symbol: "stETH",
        name: "Lido Staked ETH",
      };
      if (text.includes(ETHEREUM_STETH_ADDRESS.toLowerCase())) {
        return new Response(
          JSON.stringify([
            row(stethPair, { address: altToken, symbol: "ALT", name: "Alt" }, steth),
          ]),
          { status: 200 },
        );
      }
      if (text.includes(PWBTC_ADDRESS.toLowerCase())) {
        return new Response(
          JSON.stringify([
            row(shared, { address: altToken, symbol: "ALT", name: "Alt" }, weth),
            row(wbtcPair, { address: altToken, symbol: "ALT", name: "Alt" }, wbtc),
          ]),
          { status: 200 },
        );
      }
      if (text.includes(FORK_WETH_ADDRESS.toLowerCase())) {
        return new Response(
          JSON.stringify([
            row(shared, { address: altToken, symbol: "ALT", name: "Alt" }, weth),
          ]),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });
    const { ethereumTopPairs } = await import("../src/tools/analytics/ethereumRankings.js");
    const ranked = await ethereumTopPairs(
      { httpTimeoutMs: 1000 },
      { quotes: "extended", limit: 10 },
      { fetchImpl: fetchImpl as unknown as typeof fetch, skipSpacing: true },
    );
    expect(ranked.universe).toBe("extended");
    expect(ranked.partial).toBe(false);
    expect(ranked.anchors).toContain(PWBTC_ADDRESS);
    expect(ranked.anchors).toContain(ETHEREUM_STETH_ADDRESS);
    expect(ranked.anchors).toContain(ETHEREUM_USDC_ADDRESS);
    expect(ranked.pairs.map((pair) => pair.pair_address).sort()).toEqual(
      [shared, wbtcPair, stethPair].sort(),
    );
    expect(ranked.note).toMatch(/WBTC/);
    expect(ranked.note).toMatch(/stETH/);
    expect(ranked.note).toMatch(/not bridged e\* tokens/);
    expect(ranked.signing).toBe(false);
  });

  it("keeps published short windows and omits a missing figure", async () => {
    const { FORK_WETH_ADDRESS } = await import("../src/constants.js");
    const createdSeconds = Math.floor(Date.now() / 1000) - 10 * 86_400;
    const pair = {
      chainId: "ethereum",
      dexId: "uniswap",
      url: "https://dexscreener.com/ethereum/pair",
      pairAddress: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      baseToken: {
        address: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        name: "Bee",
        symbol: "BEE",
      },
      quoteToken: {
        address: FORK_WETH_ADDRESS,
        name: "WETH",
        symbol: "WETH",
      },
      priceUsd: "2",
      priceChange: { h24: 4.5 },
      volume: { h24: 80, h6: 20, h1: 3 },
      liquidity: { usd: 1000 },
      marketCap: 5_000_000,
      fdv: 6_000_000,
      txns: { h24: { buys: 2, sells: 1 }, h1: { buys: 1 } },
      pairCreatedAt: createdSeconds,
    };
    const fetchImpl = vi.fn(async () => {
      return new Response(JSON.stringify([pair]), { status: 200 });
    });
    const { ethereumTopPairs, ethereumTopTokens } = await import(
      "../src/tools/analytics/ethereumRankings.js"
    );
    const opts = { fetchImpl: fetchImpl as unknown as typeof fetch, skipSpacing: true };
    const ranked = await ethereumTopPairs({ httpTimeoutMs: 1000 }, { limit: 5 }, opts);
    const row = ranked.pairs[0];
    expect(row?.volume_usd_h6).toBe(20);
    expect(row?.volume_usd_h1).toBe(3);
    expect(row?.price_change_h24).toBe(4.5);
    expect(row?.txns_h1).toEqual({ buys: 1, sells: null });
    expect(row).not.toHaveProperty("txns_h6");
    expect(row?.market_cap).toBe(5_000_000);
    expect(row?.fdv).toBe(6_000_000);
    expect(row).not.toHaveProperty("volume_usd_m5");
    expect(row).not.toHaveProperty("txns_m5");
    expect(row).not.toHaveProperty("price_change_m5");
    expect(row).not.toHaveProperty("labels");
    expect(row).not.toHaveProperty("liquidity_base");
    expect(row).not.toHaveProperty("liquidity_quote");
    expect(row).not.toHaveProperty("boosts_active");
    expect(row?.pair_created_at).toBe(createdSeconds * 1000);
    expect(row?.age_days).toBeGreaterThan(9);
    expect(row?.age_days).toBeLessThan(11);
    const tokens = await ethereumTopTokens({ httpTimeoutMs: 1000 }, { limit: 5 }, opts);
    expect(tokens.tokens[0]?.best_pair_price_change_h24).toBe(4.5);
    expect(tokens.note).toMatch(/not a weighted average/);
    expect(ranked.signing).toBe(false);

    const sparse = {
      ...pair,
      marketCap: undefined,
      fdv: undefined,
    };
    const sparseFetch = vi.fn(async () => {
      return new Response(JSON.stringify([sparse]), { status: 200 });
    });
    const sparseRanked = await ethereumTopPairs(
      { httpTimeoutMs: 1000 },
      { limit: 5 },
      { fetchImpl: sparseFetch as unknown as typeof fetch, skipSpacing: true },
    );
    expect(sparseRanked.pairs[0]).not.toHaveProperty("market_cap");
    expect(sparseRanked.pairs[0]).not.toHaveProperty("fdv");
  });

  it("keeps published m5 windows, labels, and reserves and omits a missing one", async () => {
    const { FORK_WETH_ADDRESS } = await import("../src/constants.js");
    const pair = {
      chainId: "ethereum",
      dexId: "uniswap",
      url: "https://dexscreener.com/ethereum/pair",
      pairAddress: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      labels: ["v3"],
      baseToken: {
        address: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        name: "Bee",
        symbol: "BEE",
      },
      quoteToken: {
        address: FORK_WETH_ADDRESS,
        name: "WETH",
        symbol: "WETH",
      },
      priceUsd: "2",
      priceChange: { m5: -0.1, h1: 0.4, h24: 4.5 },
      volume: { h24: 80, m5: 1.5 },
      liquidity: { usd: 1000, base: 10, quote: 20 },
      boosts: { active: 6 },
      txns: { h24: { buys: 2, sells: 1 }, m5: { buys: 1, sells: 0 } },
    };
    const fetchImpl = vi.fn(async () => {
      return new Response(JSON.stringify([pair]), { status: 200 });
    });
    const { ethereumTopPairs } = await import("../src/tools/analytics/ethereumRankings.js");
    const ranked = await ethereumTopPairs(
      { httpTimeoutMs: 1000 },
      { limit: 5 },
      { fetchImpl: fetchImpl as unknown as typeof fetch, skipSpacing: true },
    );
    const row = ranked.pairs[0];
    expect(row?.volume_usd_m5).toBe(1.5);
    expect(row?.txns_m5).toEqual({ buys: 1, sells: 0 });
    expect(row?.price_change_m5).toBe(-0.1);
    expect(row?.price_change_h1).toBe(0.4);
    expect(row).not.toHaveProperty("price_change_h6");
    expect(row?.labels).toEqual(["v3"]);
    expect(row?.liquidity_base).toBe(10);
    expect(row?.liquidity_quote).toBe(20);
    expect(row?.boosts_active).toBe(6);
    expect(ranked.note).toMatch(/boosts_active/);
    expect(ranked.signing).toBe(false);
  });
});

describe("ethereum scam alerts", () => {
  const cfg = { httpTimeoutMs: 5_000 };
  const nowMs = 1_700_000_000_000;
  const youngMs = nowMs - 2 * 86_400_000;
  const youngSeconds = 1_700_000_000 - 2 * 86_400;

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  function rawPair(
    pairAddress: string,
    token: { address: string; symbol: string; name: string },
    fields: Record<string, unknown> = {},
  ) {
    return {
      chainId: "ethereum",
      dexId: "uniswap",
      url: `https://dexscreener.com/ethereum/${pairAddress}`,
      pairAddress,
      baseToken: token,
      quoteToken: {
        address: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
        name: "Wrapped Ether",
        symbol: "WETH",
      },
      ...fields,
    };
  }

  it("flags a young high-volume pool and skips missing liquidity, core originals, and old pairs", async () => {
    const { HEX_ADDRESS } = await import("../src/constants.js");
    const { normalizeDexScreenerPair } = await import("../src/data/dexscreener.js");
    const { screenEthereumWethScamAlerts } = await import(
      "../src/tools/analytics/ethereumRankings.js"
    );
    const young = rawPair(
      "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      {
        address: "0x1111111111111111111111111111111111111111",
        symbol: "YOUNG",
        name: "Young",
      },
      {
        volume: { h24: 2000 },
        liquidity: { usd: 50 },
        pairCreatedAt: youngMs,
      },
    );
    const youngSecondsPair = rawPair(
      "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      {
        address: "0x2222222222222222222222222222222222222222",
        symbol: "SECS",
        name: "Seconds",
      },
      {
        volume: { h24: 2500 },
        liquidity: { usd: 50 },
        pairCreatedAt: youngSeconds,
      },
    );
    const missingLiquidity = rawPair(
      "0xcccccccccccccccccccccccccccccccccccccccc",
      {
        address: "0x3333333333333333333333333333333333333333",
        symbol: "NOLIQ",
        name: "No Liquidity",
      },
      { volume: { h24: 2000 }, pairCreatedAt: youngMs },
    );
    const hex = rawPair(
      "0xdddddddddddddddddddddddddddddddddddddddd",
      { address: HEX_ADDRESS, symbol: "HEX", name: "HEX" },
      {
        volume: { h24: 2000 },
        liquidity: { usd: 50 },
        pairCreatedAt: youngMs,
      },
    );
    const oldPair = rawPair(
      "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
      {
        address: "0x4444444444444444444444444444444444444444",
        symbol: "OLD",
        name: "Old",
      },
      {
        volume: { h24: 2000 },
        liquidity: { usd: 50 },
        pairCreatedAt: 1_700_000_000 - 20 * 86_400,
      },
    );
    const noAge = rawPair(
      "0xffffffffffffffffffffffffffffffffffffffff",
      {
        address: "0x5555555555555555555555555555555555555555",
        symbol: "NOAGE",
        name: "No Age",
      },
      { volume: { h24: 5000 }, liquidity: { usd: 10 } },
    );
    const thin = rawPair(
      "0x1212121212121212121212121212121212121212",
      {
        address: "0x6666666666666666666666666666666666666666",
        symbol: "THIN",
        name: "Thin",
      },
      {
        volume: { h24: 100 },
        liquidity: { usd: 400 },
        txns: { h24: { buys: 30, sells: 20 } },
        pairCreatedAt: youngMs,
      },
    );
    const pairs = [
      young,
      youngSecondsPair,
      missingLiquidity,
      hex,
      oldPair,
      noAge,
      thin,
    ]
      .map((pair) => normalizeDexScreenerPair(pair))
      .filter((pair) => pair !== null);
    const alerts = screenEthereumWethScamAlerts(pairs, {
      nowMs,
      maxAgeDays: 14,
      first: 25,
    });
    const youngAlert = alerts.find((alert) => alert.pair === young.pairAddress);
    expect(youngAlert?.type).toBe("high_volume_low_liquidity_young_pair");
    expect(youngAlert?.severity).toBe("medium");
    expect(youngAlert?.evidence.volume_usd_h24).toBe(2000);
    expect(youngAlert?.evidence.liquidity_usd).toBe(50);
    const secondsAlert = alerts.find(
      (alert) => alert.pair === youngSecondsPair.pairAddress,
    );
    expect(secondsAlert?.severity).toBe("high");
    expect(secondsAlert?.evidence.volumeToLiquidity).toBe(50);
    expect(alerts.some((alert) => alert.pair === missingLiquidity.pairAddress)).toBe(
      false,
    );
    expect(alerts.some((alert) => alert.evidence.liquidity_usd === 0)).toBe(false);
    expect(alerts.some((alert) => alert.tokenHints.includes("HEX"))).toBe(false);
    expect(alerts.some((alert) => alert.pair === oldPair.pairAddress)).toBe(false);
    expect(alerts.some((alert) => alert.pair === noAge.pairAddress)).toBe(false);
    expect(
      alerts.some(
        (alert) =>
          alert.pair === thin.pairAddress &&
          alert.type === "thin_liquidity_high_activity",
      ),
    ).toBe(true);
    expect(alerts.some((alert) => alert.type === "liquidity_pull_signal")).toBe(
      false,
    );
  });

  it("returns empty alerts and source_error when DexScreener returns 503", async () => {
    const { resetDexScreenerSpacing } = await import("../src/data/dexscreener.js");
    resetDexScreenerSpacing();
    const { ethereumScamAlerts } = await import(
      "../src/tools/analytics/ethereumRankings.js"
    );
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 503 }));
    const result = await ethereumScamAlerts(
      cfg,
      { first: 25, maxAgeDays: 14, minBurnUsd: 500 },
      { fetchImpl: fetchImpl as unknown as typeof fetch, skipSpacing: true },
    );
    expect(result.alerts).toEqual([]);
    expect(result.count).toBe(0);
    expect(result.source_error).toMatch(/503/);
    expect(result.chain).toBe("ethereum");
    expect(result.chainId).toBe(1);
    expect(result.researchOnly).toBe(true);
    expect(result.signing).toBe(false);
    expect(result.source).toBe("dexscreener");
    expect(result.scoreKind).toBe("heuristic_directional");
    expect(result.settlementGrade).toBe(false);
    expect(result.minBurnUsdIgnored).toBe(true);
    expect(result.lpBurnAlerts).toBe("omitted");
    expect(result.note).toMatch(/not PulseX/);
    expect(result.note).toMatch(/not a confirmed scam/i);
    expect(result.note).toMatch(/not treated as clean/);
    expect(result.note).toMatch(/minBurnUsd is accepted and ignored/);
    expect(JSON.stringify(result.alerts)).not.toMatch(/0x/);
  });

  it("omits chain on get_scam_alerts and stays on the PulseX path", async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        urls.push(String(input));
        const payload = { data: { pairs: [], burns: [] } };
        return new Response(JSON.stringify(payload), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );
    const { resetToolRegistry } = await import("../src/tools/define.js");
    const { registerAdvancedAnalyticsTools } = await import(
      "../src/tools/analytics/advanced.js"
    );
    resetToolRegistry();
    const handlers = new Map<
      string,
      (args?: Record<string, unknown>) => Promise<{
        content: Array<{ type: string; text: string }>;
        isError?: boolean;
      }>
    >();
    const schemas = new Map<
      string,
      { safeParse: (value: unknown) => { success: boolean; data?: { chain?: string } } }
    >();
    const server = {
      registerTool: (name: string, config: { inputSchema?: unknown }, cb: unknown) => {
        if (config?.inputSchema && typeof config.inputSchema === "object") {
          schemas.set(
            name,
            config.inputSchema as {
              safeParse: (value: unknown) => {
                success: boolean;
                data?: { chain?: string };
              };
            },
          );
        }
        if (typeof cb === "function") {
          handlers.set(
            name,
            cb as (args?: Record<string, unknown>) => Promise<{
              content: Array<{ type: string; text: string }>;
              isError?: boolean;
            }>,
          );
        }
      },
    };
    registerAdvancedAnalyticsTools(server as never, baseConfig);
    const parsed = schemas.get("get_scam_alerts")?.safeParse({});
    expect(parsed?.success).toBe(true);
    expect(parsed?.data?.chain).toBe("pulsechain");

    const res = await handlers.get("get_scam_alerts")!({});
    const body = parseToolJson(res);
    expect(body.ok).toBe(true);
    expect(String(body.data?.method ?? "")).toMatch(/PulseX/);
    expect(body.data?.chain).toBeUndefined();
    expect(body.data?.source).not.toBe("dexscreener");
    expect(urls.some((url) => url.includes("dexscreener"))).toBe(false);
    expect(urls.some((url) => url.includes("example.com"))).toBe(true);
  });
});
