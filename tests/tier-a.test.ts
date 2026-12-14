/**
 * Tier A clients (BlockScout soft helpers, DefiLlama, PulseSwap) — drives
 * shipped URL/body builders, normalizers, and fail-soft HTTP boundaries.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFILLAMA_API_BASE,
  DEFILLAMA_CHAIN_NAME,
  DEFILLAMA_PROTOCOL_CHAIN,
  DEFILLAMA_COINS_API_BASE,
  DEFILLAMA_ETHEREUM_CHAIN,
  buildDefiLlamaChainsUrl,
  buildDefiLlamaCoinChartUrl,
  buildDefiLlamaDexOverviewUrl,
  buildDefiLlamaDerivativesOverviewUrl,
  buildDefiLlamaFeesOverviewUrl,
  buildDefiLlamaStablecoinChartUrl,
  buildDefiLlamaHistoricalChainTvlUrl,
  buildDefiLlamaProtocolsUrl,
  buildDefiLlamaStablecoinChainsUrl,
  DEFILLAMA_STABLECOINS_API_BASE,
  extractPulseChainTvlFromChainTvls,
  findNamedChainRow,
  findPulseChainRow,
  getEthereumChainTvl,
  getEthereumMarketOverview,
  getEthereumProtocols,
  getEthereumTokenHistory,
  getPulseChainProtocols,
  getPulseChainTvl,
  normalizeEthereumChainTvl,
  normalizeEthereumProtocols,
  isPulseChainLabel,
  normalizeEthereumCoinChart,
  normalizeHistoricalChainTvl,
  normalizePulseChainProtocols,
  normalizePulseChainTvl,
} from "../src/data/defillama.js";
import {
  PULSESWAP_API_BASE,
  PULSESWAP_NATIVE_PLS,
  PULSESWAP_PLATFORMS,
  buildPulseSwapQuoteBody,
  buildPulseSwapQuoteUrl,
  getPulseSwapQuote,
  isPulseSwapPlatform,
  normalizePulseSwapQuote,
} from "../src/data/pulseswap.js";
import {
  getContractAbiSoft,
  getLogsSoft,
  getTokenOverviewSoft,
} from "../src/data/explorer.js";
import {
  WPLS_ADDRESS,
  HEX_ADDRESS,
  PLSX_ADDRESS,
} from "../src/constants.js";
import type { AppConfig } from "../src/types.js";
import { getRegisteredTools, resetToolRegistry } from "../src/tools/define.js";
import { registerTierATools } from "../src/tools/analytics/tierA.js";
import { registerAllTools } from "../src/tools/registry.js";
import { REGISTERED_TOOL_COUNT_RESEARCH_ONLY } from "./helpers/toolInventory.js";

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
  logLevel: "error",
  httpTimeoutMs: 5000,
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetToolRegistry();
});

// ── DefiLlama ────────────────────────────────────────────────────────────

describe("DefiLlama URL builders (shipped)", () => {
  it("chains and protocols URLs hit api.llama.fi", () => {
    expect(buildDefiLlamaChainsUrl()).toBe(
      `${DEFILLAMA_API_BASE}/v2/chains`,
    );
    expect(buildDefiLlamaProtocolsUrl()).toBe(
      `${DEFILLAMA_API_BASE}/protocols`,
    );
    expect(DEFILLAMA_CHAIN_NAME).toBe("PulseChain");
    expect(DEFILLAMA_PROTOCOL_CHAIN).toBe("Pulse");
    expect(DEFILLAMA_ETHEREUM_CHAIN).toBe("Ethereum");
    expect(buildDefiLlamaHistoricalChainTvlUrl()).toBe(
      `${DEFILLAMA_API_BASE}/v2/historicalChainTvl/Ethereum`,
    );
    expect(buildDefiLlamaDexOverviewUrl()).toBe(
      `${DEFILLAMA_API_BASE}/overview/dexs/Ethereum?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true`,
    );
    expect(buildDefiLlamaFeesOverviewUrl()).toBe(
      `${DEFILLAMA_API_BASE}/overview/fees/Ethereum?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true`,
    );
    expect(buildDefiLlamaDerivativesOverviewUrl()).toBe(
      `${DEFILLAMA_API_BASE}/overview/derivatives/Ethereum?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true`,
    );
    expect(buildDefiLlamaStablecoinChartUrl()).toBe(
      `${DEFILLAMA_STABLECOINS_API_BASE}/stablecoincharts/Ethereum`,
    );
    expect(buildDefiLlamaStablecoinChainsUrl()).toBe(
      `${DEFILLAMA_STABLECOINS_API_BASE}/stablecoinchains`,
    );
    expect(
      buildDefiLlamaCoinChartUrl(
        "0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39",
        7,
        1_700_000_000,
      ),
    ).toBe(
      `${DEFILLAMA_COINS_API_BASE}/chart/ethereum:0x2b591e99afe9f32eaa6214f7b7629768c40eeb39?start=1700000000&span=7&period=1d`,
    );
  });
});

describe("DefiLlama Ethereum research reads", () => {
  it("selects the Ethereum row and does not treat EthereumClassic as Ethereum", () => {
    const body = [
      { name: "EthereumClassic", tvl: 1, tokenSymbol: "ETC" },
      { name: "Ethereum", tvl: 42, tokenSymbol: "ETH", gecko_id: "ethereum" },
    ];
    expect(findNamedChainRow(body, "Ethereum")?.tokenSymbol).toBe("ETH");
    expect(findNamedChainRow(body, "EthereumClassic")?.tokenSymbol).toBe("ETC");
  });

  it("keeps the tail of historical TVL and skips incomplete points", () => {
    const rows = normalizeHistoricalChainTvl(
      [
        { date: 1_700_000_000, tvl: 10 },
        { date: "nope", tvl: 11 },
        { date: 1_700_086_400, tvl: 12 },
        { tvl: 13 },
      ],
      1,
    );
    expect(rows).toEqual([
      {
        date: "2023-11-15",
        timestamp: 1_700_086_400,
        tvl_usd: 12,
      },
    ]);
  });

  it("does not invent OHLC when a coin chart is missing", () => {
    expect(normalizeEthereumCoinChart({ coins: {} }, "0xabc", 30)).toBeNull();
    const parsed = normalizeEthereumCoinChart(
      {
        coins: {
          "ethereum:0xabc": {
            symbol: "HEX",
            decimals: 8,
            confidence: 0.99,
            prices: [
              { timestamp: 1_700_000_000, price: 0.001 },
              { timestamp: 1_700_086_400, price: "nope" },
            ],
          },
        },
      },
      "0xAbC",
      30,
    );
    expect(parsed?.found).toBe(true);
    expect(parsed?.history).toEqual([
      {
        date: "2023-11-14",
        timestamp: 1_700_000_000,
        price_usd: 0.001,
        volume: null,
      },
    ]);
    expect(parsed?.history[0]).not.toHaveProperty("open");
  });

  it("returns null TVL fields when DefiLlama fails", async () => {
    const fetchImpl = async () => new Response("nope", { status: 503 });
    const overview = await getEthereumMarketOverview(
      { httpTimeoutMs: 1000 },
      { fetchImpl },
    );
    expect(overview.tvl_usd).toBeNull();
    expect(overview.volume_24h).toBeNull();
    expect(overview.daily).toEqual([]);
    expect(overview.top_gainers).toEqual([]);
    expect(overview.signing).toBe(false);
    expect(overview.error).toMatch(/503/);
    expect(overview.defillama_dex).toBeNull();
    expect(overview.defillama_fees).toBeNull();
    expect(overview.defillama_options).toBeNull();
    expect(overview.defillama_aggregators).toBeNull();
    expect(overview.defillama_yields).toBeNull();
    expect(overview.defillama_bridges).toBeNull();
    expect(overview.defillama_derivatives).toBeNull();
    expect(overview.stablecoins).toBeNull();
    const history = await getEthereumTokenHistory(
      { httpTimeoutMs: 1000 },
      "0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39",
      30,
      { fetchImpl, now: 1_700_000_000 },
    );
    expect(history.found).toBe(false);
    expect(history.history).toEqual([]);
    expect(history.signing).toBe(false);
    expect(history.error).toMatch(/503/);
  });

  function marketFetch(route: (url: string) => Response) {
    return async (url: string) => route(String(url));
  }

  it("fills separate DefiLlama sections and leaves PulseX volume empty", async () => {
    const fetchImpl = marketFetch((url) => {
      if (url.includes("/v2/chains")) {
        return new Response(
          JSON.stringify([
            { name: "EthereumClassic", tvl: 1, tokenSymbol: "ETC" },
            {
              name: "Ethereum",
              tvl: 100,
              tokenSymbol: "ETH",
              gecko_id: "ethereum",
            },
          ]),
          { status: 200 },
        );
      }
      if (url.includes("/v2/historicalChainTvl/")) {
        return new Response(
          JSON.stringify([
            { date: 1_700_000_000, tvl: 90 },
            { date: 1_700_086_400, tvl: 95 },
          ]),
          { status: 200 },
        );
      }
      if (url.includes("/overview/dexs/")) {
        return new Response(
          JSON.stringify({
            total24h: 10,
            total48hto24h: 0,
            total7d: 70,
            change_1d: 1.5,
            protocols: [{ name: "Uni", volume: 999 }],
            totalDataChart: [[1, 2]],
            breakdown24h: { Uni: 999 },
          }),
          { status: 200 },
        );
      }
      if (url.includes("/overview/fees/")) {
        return new Response(
          JSON.stringify({
            total24h: 3,
            total7d: "nope",
            change_1d: 0,
            protocols: [{ name: "Aave" }],
          }),
          { status: 200 },
        );
      }
      if (url.includes("/overview/options/")) {
        return new Response(
          JSON.stringify({
            total24h: 11,
            total48hto24h: 8,
            total7d: 70,
            change_1d: -1,
            protocols: [{ name: "Premia" }],
          }),
          { status: 200 },
        );
      }
      if (url.includes("/overview/aggregators/")) {
        return new Response(
          JSON.stringify({
            total24h: 6,
            total48hto24h: 0,
            total7d: "nope",
            change_1d: 2,
            protocols: [{ name: "1inch" }],
          }),
          { status: 200 },
        );
      }
      if (url.includes("stablecoinchains")) {
        return new Response(
          JSON.stringify([
            {
              name: "EthereumClassic",
              totalCirculatingUSD: { peggedUSD: 5, peggedEUR: 1 },
            },
            {
              name: "Ethereum",
              totalCirculatingUSD: { peggedUSD: 42, peggedEUR: 7 },
            },
          ]),
          { status: 200 },
        );
      }
      return new Response("missing", { status: 404 });
    });
    const overview = await getEthereumMarketOverview(
      { httpTimeoutMs: 1000 },
      { fetchImpl },
    );
    expect(overview.tvl_usd).toBe(100);
    expect(overview.daily).toHaveLength(2);
    expect(overview.volume_24h).toBeNull();
    expect(overview.volume_change_24h).toBeNull();
    expect(overview.pls_price_usd).toBeNull();
    expect(overview.pair_count).toBeNull();
    expect(overview.tx_count).toBeNull();
    expect(overview.top_gainers).toEqual([]);
    expect(overview.top_losers).toEqual([]);
    expect(overview.defillama_dex).toEqual({
      volume_24h: 10,
      volume_previous_24h: 0,
      volume_7d: 70,
      change_1d: 1.5,
      protocols: [],
      source: "defillama",
      note: expect.stringMatching(/not PulseX/),
    });
    expect(overview.defillama_dex?.note).toMatch(/volume_24h/);
    expect(overview.defillama_dex?.note).toMatch(/Chart series are not copied/);
    expect(JSON.stringify(overview.defillama_dex)).not.toMatch(/Uni|totalDataChart/);
    expect(JSON.stringify(overview.defillama_dex?.protocols)).not.toMatch(/breakdown/);
    expect(overview.defillama_fees).toMatchObject({
      fees_24h: 3,
      fees_previous_24h: null,
      fees_7d: null,
      change_1d: 0,
      source: "defillama",
    });
    expect(overview.defillama_fees?.protocols).toEqual([]);
    expect(overview.defillama_fees?.note).toMatch(/not a gas quote/i);
    expect(overview.defillama_fees?.note).toMatch(/not a transaction/i);
    expect(overview.defillama_fees).not.toHaveProperty("revenue_24h");
    expect(JSON.stringify(overview.defillama_fees)).not.toMatch(/Aave|breakdown/);
    expect(overview.defillama_options).toEqual({
      notional_24h: 11,
      notional_previous_24h: 8,
      notional_7d: 70,
      change_1d: -1,
      protocols: [],
      source: "defillama",
      note: expect.stringMatching(/not the volume_24h field/),
    });
    expect(overview.defillama_options?.note).toMatch(/Not PulseX/);
    expect(JSON.stringify(overview.defillama_options)).not.toMatch(/Premia|breakdown/);
    expect(overview.defillama_aggregators).toMatchObject({
      volume_24h: 6,
      volume_previous_24h: 0,
      volume_7d: null,
      change_1d: 2,
      source: "defillama",
    });
    expect(overview.defillama_aggregators?.protocols).toEqual([]);
    expect(overview.defillama_aggregators?.note).toMatch(/not the volume_24h field/);
    expect(JSON.stringify(overview.defillama_aggregators)).not.toMatch(/1inch|breakdown/);
    expect(overview.stablecoins).toMatchObject({
      circulating_usd: 42,
      leaders: null,
      source: "defillama",
    });
    expect(overview.stablecoins?.note).toMatch(/USD-pegged/);
    expect(overview.signing).toBe(false);
    expect(overview.method).toMatch(/PulseX volume/);
    expect(overview.method).toMatch(/not filled/);
    expect(overview.note).toMatch(/PLS price/);
    expect(overview.note).toMatch(/gainers are not filled/);
    expect(overview.error).toBeNull();
    expect(overview.defillama_yields).toBeNull();
    expect(overview.defillama_bridges).toBeNull();
    expect(overview.defillama_derivatives).toBeNull();
    expect(overview.stablecoins?.daily).toEqual([]);
    expect(overview.method).toMatch(/overview\/derivatives\/Ethereum/);
    expect(overview.method).toMatch(/stablecoincharts\/Ethereum/);
    expect(overview.method).toMatch(/overview\/bridges\/Ethereum/);
  });

  it("keeps at most eight Ethereum bridge protocols and drops a row without a figure", async () => {
    const fetchImpl = marketFetch((url) => {
      if (url.includes("/overview/bridges/")) {
        const protocols = [
          { name: "Big", total24h: 80, change_1d: 1 },
          { name: "Missing" },
          { displayName: "PulseOnly", total24h: "nope" },
        ];
        for (let i = 0; i < 9; i += 1) {
          protocols.push({ name: `Mid${i}`, total24h: 30 - i, change_1d: 0 });
        }
        return new Response(
          JSON.stringify({
            total24h: 12,
            total48hto24h: 9,
            total7d: 40,
            change_1d: 2,
            protocols,
            totalDataChart: [[1, 2]],
          }),
          { status: 200 },
        );
      }
      if (url.includes("/v2/chains")) {
        return new Response(JSON.stringify([{ name: "Ethereum", tvl: 50 }]), {
          status: 200,
        });
      }
      return new Response("missing", { status: 404 });
    });
    const overview = await getEthereumMarketOverview(
      { httpTimeoutMs: 1000 },
      { fetchImpl },
    );
    expect(overview.tvl_usd).toBe(50);
    expect(overview.volume_24h).toBeNull();
    expect(overview.defillama_bridges?.volume_24h).toBe(12);
    expect(overview.defillama_bridges?.protocols).toHaveLength(8);
    expect(overview.defillama_bridges?.protocols[0]?.name).toBe("Big");
    expect(overview.defillama_bridges?.protocols.map((row) => row.name)).not.toContain(
      "Missing",
    );
    expect(overview.defillama_bridges?.protocols.map((row) => row.name)).toContain("Mid6");
    expect(overview.defillama_bridges?.protocols.map((row) => row.name)).not.toContain(
      "Mid7",
    );
    expect(JSON.stringify(overview.defillama_bridges)).not.toMatch(/totalDataChart|PulseOnly/);
    expect(overview.defillama_bridges?.note).toMatch(/not OmniBridge relay/);
    expect(overview.defillama_dex).toBeNull();
    expect(overview.signing).toBe(false);
  });

  it("adds a capped derivatives section and the last eight stablecoin totals", async () => {
    const protocols = [
      { name: "Missing" },
      ...Array.from({ length: 9 }, (_, i) => ({
        name: `Deriv${i}`,
        total24h: 9 - i,
        change_1d: 1,
      })),
    ];
    const chart = [
      { date: "nope", totalCirculatingUSD: { peggedUSD: 1 } },
      { date: 1_700_000_000, totalCirculating: { peggedUSD: 1, peggedEUR: 99 } },
      { date: 1_700_086_400, totalCirculatingUSD: { peggedEUR: 7 } },
      ...Array.from({ length: 9 }, (_, i) => ({
        date: 1_700_172_800 + i * 86_400,
        totalCirculatingUSD: { peggedUSD: i + 2, peggedEUR: 99 },
      })),
    ];
    const fetchImpl = marketFetch((url) => {
      if (url.includes("/v2/chains")) {
        return new Response(
          JSON.stringify([{ name: "Ethereum", tvl: 50, tokenSymbol: "ETH" }]),
          { status: 200 },
        );
      }
      if (url.includes("/v2/historicalChainTvl/")) {
        return new Response(JSON.stringify([{ date: 1_700_000_000, tvl: 40 }]), {
          status: 200,
        });
      }
      if (url.includes("/overview/derivatives/")) {
        expect(url).toContain("excludeTotalDataChartBreakdown=true");
        return new Response(
          JSON.stringify({
            total24h: 20,
            total48hto24h: 15,
            total7d: 100,
            change_1d: 0.5,
            protocols,
            totalDataChart: [[1, 2]],
            totalDataChartBreakdown: [[1, { Gmx: 2 }]],
          }),
          { status: 200 },
        );
      }
      if (url.includes("stablecoinchains")) {
        return new Response(
          JSON.stringify([
            { name: "Ethereum", totalCirculatingUSD: { peggedUSD: 42, peggedEUR: 7 } },
          ]),
          { status: 200 },
        );
      }
      if (url.includes("/stablecoincharts/")) {
        return new Response(JSON.stringify(chart), { status: 200 });
      }
      return new Response("missing", { status: 404 });
    });
    const overview = await getEthereumMarketOverview(
      { httpTimeoutMs: 1000 },
      { fetchImpl },
    );
    expect(overview.tvl_usd).toBe(50);
    expect(overview.volume_24h).toBeNull();
    expect(overview.defillama_derivatives?.volume_24h).toBe(20);
    expect(overview.defillama_derivatives?.volume_previous_24h).toBe(15);
    expect(overview.defillama_derivatives?.volume_7d).toBe(100);
    expect(overview.defillama_derivatives?.change_1d).toBe(0.5);
    expect(overview.defillama_derivatives?.protocols).toHaveLength(8);
    expect(overview.defillama_derivatives?.protocols[0]?.name).toBe("Deriv0");
    expect(overview.defillama_derivatives?.protocols.map((row) => row.name)).not.toContain(
      "Missing",
    );
    expect(overview.defillama_derivatives?.protocols.map((row) => row.name)).not.toContain(
      "Deriv8",
    );
    expect(overview.defillama_derivatives?.note).toMatch(/Not options notional/);
    expect(overview.defillama_derivatives?.note).toMatch(/not PulseX/);
    expect(JSON.stringify(overview.defillama_derivatives)).not.toMatch(
      /totalDataChart|Gmx|breakdown/,
    );
    expect(overview.stablecoins?.circulating_usd).toBe(42);
    expect(overview.stablecoins?.daily).toHaveLength(8);
    expect(overview.stablecoins?.daily[0]?.circulating_usd).toBe(3);
    expect(overview.stablecoins?.daily[7]?.circulating_usd).toBe(10);
    expect(overview.stablecoins?.daily.map((row) => row.circulating_usd)).not.toContain(1);
    expect(JSON.stringify(overview.stablecoins?.daily)).not.toMatch(/peggedEUR|99/);
    expect(overview.stablecoins?.note).toMatch(/Per-asset chart series are not copied/);
    expect(overview.signing).toBe(false);
  });

  it("keeps at most eight Ethereum yield pools and drops rows without a figure", async () => {
    const fetchImpl = marketFetch((url) => {
      if (url.includes("/v2/chains")) {
        return new Response(
          JSON.stringify([{ name: "Ethereum", tvl: 50, tokenSymbol: "ETH" }]),
          { status: 200 },
        );
      }
      if (url.includes("/v2/historicalChainTvl/")) {
        return new Response(JSON.stringify([{ date: 1_700_000_000, tvl: 40 }]), {
          status: 200,
        });
      }
      if (url.includes("yields.llama.fi/pools")) {
        const rows: Array<Record<string, unknown>> = [
          {
            chain: "Ethereum",
            project: "Missing",
            symbol: "NOAPY",
            tvlUsd: 9,
            apy: "nope",
            predictions: { predictedClass: "stable" },
          },
          {
            chain: "Pulse",
            project: "PulseOnly",
            symbol: "PLS",
            tvlUsd: 100,
            apy: 20,
          },
          {
            chain: "Ethereum",
            project: "Big",
            symbol: "ETH",
            pool: "pool-big",
            tvlUsd: 80,
            apy: 4,
            apyBase: 3,
            apyReward: 1,
            mu: 1,
            sigma: 2,
          },
          {
            chain: "Ethereum",
            project: "Small",
            symbol: "USDC",
            pool: "pool-small",
            tvlUsd: 10,
            apy: 1,
          },
        ];
        for (let i = 0; i < 10; i += 1) {
          rows.push({
            chain: "Ethereum",
            project: `Mid${i}`,
            symbol: "DAI",
            pool: `pool-${i}`,
            tvlUsd: 20 + i,
            apy: 2,
          });
        }
        return new Response(JSON.stringify({ status: "success", data: rows }), {
          status: 200,
        });
      }
      return new Response("missing", { status: 404 });
    });
    const overview = await getEthereumMarketOverview(
      { httpTimeoutMs: 1000 },
      { fetchImpl },
    );
    expect(overview.tvl_usd).toBe(50);
    expect(overview.defillama_dex).toBeNull();
    expect(overview.defillama_yields?.pools).toHaveLength(8);
    expect(overview.defillama_yields?.pools[0]).toEqual({
      project: "Big",
      symbol: "ETH",
      pool: "pool-big",
      tvl_usd: 80,
      apy: 4,
      apy_base: 3,
      apy_reward: 1,
    });
    const projects = overview.defillama_yields?.pools.map((row) => row.project) ?? [];
    expect(projects).not.toContain("Missing");
    expect(projects).not.toContain("PulseOnly");
    expect(projects).not.toContain("Small");
    expect(projects).toContain("Mid9");
    expect(JSON.stringify(overview.defillama_yields)).not.toMatch(
      /predictions|sigma|PulseOnly/,
    );
    expect(overview.defillama_yields?.note).toMatch(/not a deposit/);
    expect(overview.signing).toBe(false);
  });

  it("keeps TVL when the DEX, fees, and stablecoin reads fail", async () => {
    const fetchImpl = marketFetch((url) => {
      if (url.includes("/v2/chains")) {
        return new Response(
          JSON.stringify([{ name: "Ethereum", tvl: 77, tokenSymbol: "ETH" }]),
          { status: 200 },
        );
      }
      if (url.includes("/v2/historicalChainTvl/")) {
        return new Response(
          JSON.stringify([{ date: 1_700_000_000, tvl: 70 }]),
          { status: 200 },
        );
      }
      return new Response("nope", { status: 503 });
    });
    const overview = await getEthereumMarketOverview(
      { httpTimeoutMs: 1000 },
      { fetchImpl },
    );
    expect(overview.tvl_usd).toBe(77);
    expect(overview.daily).toHaveLength(1);
    expect(overview.volume_24h).toBeNull();
    expect(overview.volume_change_24h).toBeNull();
    expect(overview.pls_price_usd).toBeNull();
    expect(overview.pair_count).toBeNull();
    expect(overview.tx_count).toBeNull();
    expect(overview.top_gainers).toEqual([]);
    expect(overview.top_losers).toEqual([]);
    expect(overview.defillama_dex).toBeNull();
    expect(overview.defillama_fees).toBeNull();
    expect(overview.defillama_options).toBeNull();
    expect(overview.defillama_aggregators).toBeNull();
    expect(overview.defillama_yields).toBeNull();
    expect(overview.stablecoins).toBeNull();
    expect(overview.error).toBeNull();
  });

  it("adds fee revenue only when DefiLlama publishes a finite figure", async () => {
    const fetchImpl = marketFetch((url) => {
      if (url.includes("/overview/fees/")) {
        return new Response(
          JSON.stringify({
            total24h: 3,
            totalRevenue24h: 1.5,
            protocols: [
              { name: "HasRevenue", total24h: 8, revenue24h: 2, change_1d: 0 },
              { name: "FeesOnly", total24h: 9, revenue24h: "nope" },
              { name: "MissingFee" },
            ],
            dailyRevenue: [[1, 2]],
          }),
          { status: 200 },
        );
      }
      if (url.includes("/overview/dexs/")) {
        return new Response(
          JSON.stringify({
            total24h: 4,
            totalRevenue24h: 99,
            protocols: [{ name: "Uni", total24h: 4, revenue24h: 50 }],
          }),
          { status: 200 },
        );
      }
      if (url.includes("/v2/chains")) {
        return new Response(JSON.stringify([{ name: "Ethereum", tvl: 1 }]), { status: 200 });
      }
      if (url.includes("/v2/historicalChainTvl/")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      return new Response("missing", { status: 404 });
    });
    const overview = await getEthereumMarketOverview(
      { httpTimeoutMs: 1000 },
      { fetchImpl },
    );
    expect(overview.defillama_fees?.revenue_24h).toBe(1.5);
    expect(overview.defillama_fees?.fees_24h).toBe(3);
    expect(overview.defillama_fees?.protocols).toEqual([
      {
        name: "FeesOnly",
        slug: null,
        category: null,
        total_24h: 9,
        change_1d: null,
      },
      {
        name: "HasRevenue",
        slug: null,
        category: null,
        total_24h: 8,
        change_1d: 0,
        revenue_24h: 2,
      },
    ]);
    expect(overview.defillama_fees?.note).toMatch(/not summed/);
    expect(JSON.stringify(overview.defillama_fees)).not.toMatch(/dailyRevenue/);
    expect(overview.defillama_dex?.protocols[0]).not.toHaveProperty("revenue_24h");
    expect(overview.defillama_dex).not.toHaveProperty("revenue_24h");
    expect(overview.volume_24h).toBeNull();
  });

  it("drops only the DefiLlama section whose request failed", async () => {
    const fetchImpl = marketFetch((url) => {
      if (url.includes("/v2/chains")) {
        return new Response(
          JSON.stringify([{ name: "Ethereum", tvl: 88 }]),
          { status: 200 },
        );
      }
      if (url.includes("/v2/historicalChainTvl/")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes("/overview/fees/")) {
        return new Response("nope", { status: 503 });
      }
      if (url.includes("/overview/dexs/")) {
        return new Response(JSON.stringify({ total24h: 4 }), { status: 200 });
      }
      if (url.includes("stablecoinchains")) {
        return new Response(
          JSON.stringify([
            { name: "Ethereum", totalCirculatingUSD: { peggedUSD: 9 } },
          ]),
          { status: 200 },
        );
      }
      return new Response("missing", { status: 404 });
    });
    const overview = await getEthereumMarketOverview(
      { httpTimeoutMs: 1000 },
      { fetchImpl },
    );
    expect(overview.tvl_usd).toBe(88);
    expect(overview.volume_24h).toBeNull();
    expect(overview.defillama_dex?.volume_24h).toBe(4);
    expect(overview.defillama_fees).toBeNull();
    expect(overview.defillama_options).toBeNull();
    expect(overview.defillama_aggregators).toBeNull();
    expect(overview.defillama_yields).toBeNull();
    expect(overview.stablecoins?.circulating_usd).toBe(9);
    expect(overview.stablecoins?.leaders).toBeNull();
  });

  it("keeps capped protocol and USD stablecoin leaders and drops rows without a figure", () => {
    const fetchImpl = marketFetch((url) => {
      if (url.includes("/overview/dexs/")) {
        return new Response(
          JSON.stringify({
            total24h: 10,
            protocols: [
              { name: "Missing" },
              {
                displayName: "Small",
                name: "small-raw",
                slug: "small",
                category: "Dexs",
                total24h: 1,
                change_1d: 0,
                logo: "https://example.invalid/logo.png",
                chains: ["Ethereum"],
              },
              {
                name: "Big",
                slug: "big",
                total24h: 9,
                change_1d: "nope",
                breakdown24h: { Big: 9 },
              },
            ],
            totalDataChart: [[1, 2]],
          }),
          { status: 200 },
        );
      }
      if (url.includes("/stablecoins?")) {
        return new Response(
          JSON.stringify({
            peggedAssets: [
              {
                name: "Euro",
                symbol: "EURC",
                pegType: "peggedEUR",
                chainCirculating: { Ethereum: { current: { peggedEUR: 4 } } },
              },
              {
                name: "Tether",
                symbol: "USDT",
                id: 1,
                pegType: "peggedUSD",
                chainCirculating: {
                  Ethereum: {
                    current: { peggedUSD: 20 },
                    circulatingPrevDay: { peggedUSD: 19 },
                  },
                },
              },
              { name: "Broken", symbol: "X", pegType: "peggedUSD" },
              {
                name: "Circle",
                symbol: "USDC",
                id: "2",
                pegType: "peggedUSD",
                chainCirculating: { Ethereum: { current: { peggedUSD: 30 } } },
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes("stablecoinchains")) {
        return new Response(
          JSON.stringify([
            { name: "Ethereum", totalCirculatingUSD: { peggedUSD: 42, peggedEUR: 7 } },
          ]),
          { status: 200 },
        );
      }
      return new Response("missing", { status: 404 });
    });
    return getEthereumMarketOverview({ httpTimeoutMs: 1000 }, { fetchImpl }).then(
      (overview) => {
        expect(overview.volume_24h).toBeNull();
        expect(overview.defillama_dex?.protocols).toEqual([
          {
            name: "Big",
            slug: "big",
            category: null,
            total_24h: 9,
            change_1d: null,
          },
          {
            name: "Small",
            slug: "small",
            category: "Dexs",
            total_24h: 1,
            change_1d: 0,
          },
        ]);
        expect(JSON.stringify(overview.defillama_dex)).not.toMatch(
          /logo|breakdown24h|totalDataChart|Missing/,
        );
        expect(overview.stablecoins?.circulating_usd).toBe(42);
        expect(overview.stablecoins?.leaders).toEqual([
          {
            name: "Circle",
            symbol: "USDC",
            id: "2",
            circulating_usd: 30,
            circulating_previous_day_usd: null,
          },
          {
            name: "Tether",
            symbol: "USDT",
            id: "1",
            circulating_usd: 20,
            circulating_previous_day_usd: 19,
          },
        ]);
        expect(JSON.stringify(overview.stablecoins)).not.toMatch(/EURC|peggedEUR/);
        expect(overview.defillama_fees).toBeNull();
      },
    );
  });
});

describe("DefiLlama normalizers (shipped)", () => {
  it("isPulseChainLabel matches Pulse / PulseChain", () => {
    expect(isPulseChainLabel("Pulse")).toBe(true);
    expect(isPulseChainLabel("PulseChain")).toBe(true);
    expect(isPulseChainLabel("Ethereum")).toBe(false);
  });

  it("extractPulseChainTvlFromChainTvls prefers bare Pulse", () => {
    expect(
      extractPulseChainTvlFromChainTvls({
        Pulse: 1_000,
        "Pulse-staking": 50,
        Ethereum: 9_000,
      }),
    ).toBe(1_000);
    expect(extractPulseChainTvlFromChainTvls(null)).toBeNull();
  });

  it("findPulseChainRow + normalizePulseChainTvl", () => {
    const body = [
      { name: "Ethereum", tvl: 50e9 },
      {
        name: "PulseChain",
        tvl: 52_000_000,
        tokenSymbol: "PLS",
        gecko_id: "pulsechain",
      },
    ];
    expect(findPulseChainRow(body)?.name).toBe("PulseChain");
    const n = normalizePulseChainTvl(body, "2026-01-01T00:00:00.000Z");
    expect(n).not.toBeNull();
    expect(n!.tvl).toBe(52_000_000);
    expect(n!.tokenSymbol).toBe("PLS");
    expect(n!.note).toMatch(/advisory/i);
  });

  it("normalizePulseChainProtocols ranks by pulseTvl and filters Dexs", () => {
    const body = [
      {
        name: "PulseX V2",
        slug: "pulsex-v2",
        category: "Dexs",
        tvl: 16e6,
        chains: ["Pulse"],
        chainTvls: { Pulse: 16e6 },
      },
      {
        name: "Other Lend",
        slug: "lend",
        category: "Lending",
        tvl: 2e6,
        chains: ["Pulse"],
        chainTvls: { Pulse: 2e6 },
      },
      {
        name: "EthOnly",
        slug: "eth",
        category: "Dexs",
        tvl: 1e9,
        chains: ["Ethereum"],
        chainTvls: { Ethereum: 1e9 },
      },
    ];
    const all = normalizePulseChainProtocols(body, { limit: 10 });
    expect(all.protocolCount).toBe(2);
    expect(all.protocols[0].name).toBe("PulseX V2");
    expect(all.note).toMatch(/advisory|Pulse/i);

    const dexs = normalizePulseChainProtocols(body, {
      limit: 10,
      category: "Dexs",
    });
    expect(dexs.protocolCount).toBe(1);
    expect(dexs.protocols[0].slug).toBe("pulsex-v2");
  });
});

describe("DefiLlama soft-fail HTTP (shipped)", () => {
  it("getPulseChainTvl soft-fails on network error", async () => {
    const result = await getPulseChainTvl(baseConfig, {
      fetchImpl: async () => {
        throw new Error("ECONNRESET");
      },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.source).toBe("defillama");
      expect(result.reason).toMatch(/network|ECONNRESET/i);
    }
  });

  it("getPulseChainTvl soft-fails on HTTP 500", async () => {
    const result = await getPulseChainTvl(baseConfig, {
      fetchImpl: async () =>
        ({
          ok: false,
          status: 500,
          json: async () => ({}),
        }) as Response,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(500);
      expect(result.source).toBe("defillama");
    }
  });

  it("getPulseChainTvl success path normalizes fixture", async () => {
    const result = await getPulseChainTvl(baseConfig, {
      fetchImpl: async () =>
        ({
          ok: true,
          status: 200,
          json: async () => [
            { name: "PulseChain", tvl: 12_345, tokenSymbol: "PLS" },
          ],
        }) as Response,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.source).toBe("defillama");
      expect(result.advisory).toBe(true);
      expect(result.data.tvl).toBe(12_345);
    }
  });

  it("getPulseChainProtocols soft-fails on timeout abort", async () => {
    const result = await getPulseChainProtocols(baseConfig, {
      fetchImpl: async (_url, init) => {
        const err = new Error("aborted");
        err.name = "AbortError";
        // honor abort signal if present
        void init;
        throw err;
      },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toMatch(/timed out/i);
    }
  });
});

describe("DefiLlama Ethereum chain reads", () => {
  const chainsBody = [
    { name: "EthereumPoW", tvl: 9, tokenSymbol: "ETHW" },
    { name: "EthereumClassic", tvl: 8, tokenSymbol: "ETC" },
    { name: "Ethereum", tvl: 42, tokenSymbol: "ETH" },
    { name: "PulseChain", tvl: 5, tokenSymbol: "PLS", gecko_id: "pulsechain" },
  ];

  it("selects the exact Ethereum row and fails soft without inventing TVL", () => {
    const row = normalizeEthereumChainTvl(chainsBody);
    expect(row).toMatchObject({
      chain: "ethereum",
      chainId: 1,
      name: "Ethereum",
      tvl: 42,
    });
    expect(row?.note).toMatch(/DefiLlama Ethereum chain TVL/);
    expect(row?.note).toMatch(/not PulseChain/);
    expect(
      normalizeEthereumChainTvl([
        { name: "EthereumClassic", tvl: 8 },
        { name: "EthereumPoW", tvl: 9 },
      ]),
    ).toBeNull();
  });

  it("getEthereumChainTvl soft-fails on HTTP errors and on a missing Ethereum row", async () => {
    const httpFail = await getEthereumChainTvl(baseConfig, {
      fetchImpl: async () =>
        ({
          ok: false,
          status: 500,
          json: async () => ({}),
        }) as Response,
    });
    expect(httpFail.ok).toBe(false);
    if (!httpFail.ok) {
      expect(httpFail.source).toBe("defillama");
      expect(httpFail.reason).toMatch(/500/);
      expect(httpFail).not.toHaveProperty("data");
    }

    const missing = await getEthereumChainTvl(baseConfig, {
      fetchImpl: async () =>
        ({
          ok: true,
          status: 200,
          json: async () => [
            { name: "EthereumClassic", tvl: 1 },
            { name: "EthereumPoW", tvl: 2 },
          ],
        }) as Response,
    });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.reason).toMatch(/Ethereum/);
      expect(JSON.stringify(missing)).not.toMatch(/"tvl"/);
    }
  });

  it("keeps the Ethereum TVL snapshot when history fails and caps the tail", async () => {
    const kept = await getEthereumChainTvl(baseConfig, {
      fetchImpl: async (url) => {
        const text = String(url);
        if (text.includes("/v2/historicalChainTvl/")) {
          return { ok: false, status: 503, json: async () => ({}) } as Response;
        }
        return {
          ok: true,
          status: 200,
          json: async () => [{ name: "Ethereum", tvl: 42, tokenSymbol: "ETH" }],
        } as Response;
      },
    });
    expect(kept.ok).toBe(true);
    if (kept.ok) {
      expect(kept.data.tvl).toBe(42);
      expect(kept.data.daily).toEqual([]);
      expect(kept.data.note).toMatch(/snapshot was kept/);
    }
    const dated = Array.from({ length: 10 }, (_, index) => ({
      date: 1_700_000_000 + index * 86_400,
      tvl: index,
    }));
    const tailed = await getEthereumChainTvl(baseConfig, {
      fetchImpl: async (url) => {
        const text = String(url);
        if (text.includes("/v2/historicalChainTvl/")) {
          return { ok: true, status: 200, json: async () => dated } as Response;
        }
        return {
          ok: true,
          status: 200,
          json: async () => [{ name: "Ethereum", tvl: 42, tokenSymbol: "ETH" }],
        } as Response;
      },
    });
    expect(tailed.ok).toBe(true);
    if (tailed.ok) {
      expect(tailed.data.daily).toHaveLength(8);
      expect(tailed.data.daily[0]?.tvl_usd).toBe(2);
      expect(tailed.data.daily[7]?.tvl_usd).toBe(9);
      expect(tailed.data.note).toMatch(/not the full chart/);
    }
  });

  it("ranks finite Ethereum TVL and omits a missing figure instead of zero", () => {
    const body = [
      {
        name: "Uniswap",
        slug: "uniswap",
        category: "Dexs",
        tvl: 100,
        chains: ["Ethereum"],
        chainTvls: { Ethereum: 40, "Ethereum-staking": 999 },
      },
      {
        name: "Aave",
        slug: "aave",
        category: "Lending",
        tvl: 80,
        chains: ["Ethereum", "Pulse"],
        chainTvls: { Ethereum: 90, Pulse: 1 },
      },
      {
        name: "Listed only",
        slug: "listed",
        category: "Dexs",
        tvl: 5,
        chains: ["Ethereum"],
        chainTvls: { "Ethereum-staking": 5 },
      },
      {
        name: "Classic",
        slug: "classic",
        category: "Dexs",
        tvl: 7,
        chains: ["EthereumClassic"],
        chainTvls: { EthereumClassic: 7 },
      },
      {
        name: "PoW",
        slug: "pow",
        category: "Dexs",
        tvl: 7,
        chains: ["EthereumPoW"],
        chainTvls: { EthereumPoW: 7 },
      },
      {
        name: "Zero",
        slug: "zero",
        category: "Dexs",
        tvl: 1,
        chains: ["Pulse"],
        chainTvls: { Ethereum: 0 },
      },
    ];
    const ranked = normalizeEthereumProtocols(body, { limit: 10 });
    expect(ranked.chain).toBe("ethereum");
    expect(ranked.chainId).toBe(1);
    expect(ranked.chainFilter).toBe("Ethereum");
    expect(ranked.note).toMatch(/not PulseX/);
    expect(ranked.note).toMatch(/historical/);
    expect(ranked.protocols.map((row) => row.slug)).toEqual([
      "aave",
      "uniswap",
      "zero",
    ]);
    expect(ranked.protocols[0]).not.toHaveProperty("pulseTvl");
    expect(ranked.protocols[1]?.ethereumTvl).toBe(40);
    expect(ranked.protocols[2]?.ethereumTvl).toBe(0);

    const dexs = normalizeEthereumProtocols(body, {
      limit: 10,
      category: "Dexs",
    });
    expect(dexs.protocols.map((row) => row.slug)).toEqual(["uniswap", "zero"]);
  });

  it("keeps the PulseChain DefiLlama tool payload unchanged", async () => {
    const protocolsBody = [
      {
        name: "PulseX",
        slug: "pulsex",
        category: "Dexs",
        tvl: 16,
        chains: ["Pulse"],
        chainTvls: { Pulse: 16 },
      },
      {
        name: "Uniswap",
        slug: "uniswap",
        category: "Dexs",
        tvl: 100,
        chains: ["Ethereum"],
        chainTvls: { Ethereum: 40 },
      },
    ];
    const fetchImpl = vi.fn(async (url: string) => {
      const target = String(url);
      if (target.includes("/v2/chains")) {
        return {
          ok: true,
          status: 200,
          json: async () => chainsBody,
        } as Response;
      }
      if (target.includes("/protocols")) {
        return {
          ok: true,
          status: 200,
          json: async () => protocolsBody,
        } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });
    vi.stubGlobal("fetch", fetchImpl);

    const handlers = new Map<
      string,
      (args?: Record<string, unknown>) => Promise<{
        content: Array<{ text: string }>;
      }>
    >();
    resetToolRegistry();
    registerTierATools(
      {
        registerTool: (name: string, _config: unknown, cb: unknown) => {
          handlers.set(
            name,
            cb as (args?: Record<string, unknown>) => Promise<{
              content: Array<{ text: string }>;
            }>,
          );
        },
      } as never,
      baseConfig,
    );

    const parse = async (
      name: string,
      args?: Record<string, unknown>,
    ): Promise<Record<string, unknown>> => {
      const res = await handlers.get(name)!(args);
      return JSON.parse(res.content[0]!.text) as Record<string, unknown>;
    };

    const directTvl = await getPulseChainTvl(baseConfig, { fetchImpl });
    const omitted = await parse("defillama_pulsechain_tvl");
    const explicit = await parse("defillama_pulsechain_tvl", {
      chain: "pulsechain",
    });
    expect(directTvl.ok).toBe(true);
    if (!directTvl.ok) return;
    const omittedData = (omitted.data as { data: Record<string, unknown> }).data;
    const explicitData = (explicit.data as { data: Record<string, unknown> }).data;
    expect(Object.keys(omittedData).sort()).toEqual(
      Object.keys(directTvl.data).sort(),
    );
    expect(Object.keys(explicitData).sort()).toEqual(
      Object.keys(directTvl.data).sort(),
    );
    expect(omittedData.name).toBe("PulseChain");
    expect(omittedData.tvl).toBe(5);
    expect(omittedData).not.toHaveProperty("chain");
    expect(explicitData).not.toHaveProperty("chain");

    const ethTvl = await parse("defillama_pulsechain_tvl", { chain: "ethereum" });
    const ethTvlData = (ethTvl.data as { ok: boolean; data: Record<string, unknown> });
    expect(ethTvlData.ok).toBe(true);
    expect(ethTvlData.data).toMatchObject({
      chain: "ethereum",
      chainId: 1,
      name: "Ethereum",
      tvl: 42,
    });
    expect(String(ethTvlData.data.note)).toMatch(/not PulseChain/);

    const directProtocols = await getPulseChainProtocols(baseConfig, {
      fetchImpl,
      limit: 20,
    });
    const pulseProtocols = await parse("defillama_pulsechain_protocols");
    expect(directProtocols.ok).toBe(true);
    if (!directProtocols.ok) return;
    const pulsePayload = (
      pulseProtocols.data as { data: Record<string, unknown> }
    ).data;
    expect(Object.keys(pulsePayload).sort()).toEqual(
      Object.keys(directProtocols.data).sort(),
    );
    expect(pulsePayload.chainFilter).toBe("Pulse");
    expect(pulsePayload).not.toHaveProperty("chain");
    const pulseRows = pulsePayload.protocols as Array<Record<string, unknown>>;
    expect(pulseRows.map((row) => row.slug)).toEqual(["pulsex"]);
    expect(pulseRows[0]).toHaveProperty("pulseTvl", 16);
    expect(pulseRows[0]).not.toHaveProperty("ethereumTvl");

    const ethProtocols = await parse("defillama_pulsechain_protocols", {
      chain: "ethereum",
    });
    const ethPayload = (
      ethProtocols.data as { data: Record<string, unknown> }
    ).data;
    expect(ethPayload.chain).toBe("ethereum");
    expect(ethPayload.chainId).toBe(1);
    expect(ethPayload.chainFilter).toBe("Ethereum");
    expect(String(ethPayload.note)).toMatch(/historical/);
    const ethRows = ethPayload.protocols as Array<Record<string, unknown>>;
    expect(ethRows.map((row) => row.slug)).toEqual(["uniswap"]);
    expect(ethRows[0]).toHaveProperty("ethereumTvl", 40);
    expect(ethRows[0]).not.toHaveProperty("pulseTvl");
  });

  it("getEthereumProtocols soft-fails like the PulseChain helper", async () => {
    const result = await getEthereumProtocols(baseConfig, {
      fetchImpl: async () =>
        ({
          ok: false,
          status: 502,
          json: async () => ({}),
        }) as Response,
    });
    expect(result).toMatchObject({
      ok: false,
      source: "defillama",
      status: 502,
      path: "/protocols",
    });
    if (!result.ok) {
      expect(result.reason).toMatch(/502/);
      expect(result).not.toHaveProperty("data");
    }
  });
});

// ── PulseSwap ────────────────────────────────────────────────────────────

describe("PulseSwap builders (shipped)", () => {
  it("quote URLs and platforms", () => {
    expect(buildPulseSwapQuoteUrl("standard")).toBe(
      `${PULSESWAP_API_BASE}/quotes`,
    );
    expect(buildPulseSwapQuoteUrl("advanced")).toBe(
      `${PULSESWAP_API_BASE}/quotes/advanced`,
    );
    expect(isPulseSwapPlatform("mixed")).toBe(true);
    expect(isPulseSwapPlatform("pulsex")).toBe(false);
    expect(PULSESWAP_PLATFORMS).toContain("pulsex_v2");
  });

  it("buildPulseSwapQuoteBody forces chainId 369 and field names", () => {
    const built = buildPulseSwapQuoteBody({
      fromToken: PULSESWAP_NATIVE_PLS,
      toToken: WPLS_ADDRESS,
      amountIn: "1000000000000000000",
      platform: "pulsex_v2",
      slippage: 0.5,
    });
    expect(built.error).toBeUndefined();
    expect(built.body.chainId).toBe(369);
    expect(built.body.fromToken).toBe(PULSESWAP_NATIVE_PLS);
    expect(built.body.toToken).toBe(WPLS_ADDRESS);
    expect(built.body.amountIn).toBe("1000000000000000000");
    expect(built.body.platform).toBe("pulsex_v2");
    expect(built.body.slippage).toBe(0.5);
    expect(built.path).toBe("/quotes");
  });

  it("buildPulseSwapQuoteBody rejects bad platform and wrong chain", () => {
    const badPlat = buildPulseSwapQuoteBody({
      fromToken: WPLS_ADDRESS,
      toToken: HEX_ADDRESS,
      amountIn: "1",
      platform: "not_a_dex",
    });
    expect(badPlat.error).toMatch(/Invalid platform/i);

    const badChain = buildPulseSwapQuoteBody({
      fromToken: WPLS_ADDRESS,
      toToken: HEX_ADDRESS,
      amountIn: "1",
      chainId: 1,
    });
    expect(badChain.error).toMatch(/chainId|369/i);
  });

  it("normalizePulseSwapQuote exposes amountIn/out and quoteReady", () => {
    const data = normalizePulseSwapQuote(
      {
        success: true,
        message: "OK",
        timestamp: "t",
        data: {
          success: true,
          quoteId: "q1",
          amountIn: "1000",
          amountOut: "900",
          amountOutUSD: "1.2",
          gasEstimate: 120000,
          tx: null,
        },
      },
      {
        platform: "mixed",
        chainId: 369,
        fromToken: WPLS_ADDRESS,
        toToken: HEX_ADDRESS,
        slippage: 1,
        mode: "standard",
        requestAmountIn: "1000",
      },
    );
    expect(data.amountIn).toBe("1000");
    expect(data.amountInRequested).toBe("1000");
    expect(data.amountInUpstream).toBe("1000");
    expect(data.amountOut).toBe("900");
    expect(data.quoteReady).toBe(true);
    expect(data.priceUsdReady).toBe(true);
    expect(data.executionReady).toBe(false);
    expect(data.amountInUpstreamZero).toBe(false);
    expect(data.note).toMatch(/advisory|not a swap execution/i);
    expect(data.txAdvisory).toBeNull();
  });

  it("normalizePulseSwapQuote echoes request amountIn when upstream is 0/empty", () => {
    const requested = "5000000000000000000";
    const zeroed = normalizePulseSwapQuote(
      {
        success: true,
        data: {
          success: true,
          amountIn: "0",
          amountOut: "123456",
          amountOutUSD: "0",
          gasEstimate: 99_000,
        },
      },
      {
        platform: "mixed",
        chainId: 369,
        fromToken: WPLS_ADDRESS,
        toToken: HEX_ADDRESS,
        slippage: 0.5,
        mode: "standard",
        requestAmountIn: requested,
      },
    );
    expect(zeroed.amountIn).toBe(requested);
    expect(zeroed.amountInRequested).toBe(requested);
    expect(zeroed.amountInUpstream).toBe("0");
    expect(zeroed.amountOut).toBe("123456");
    // H3: advisory amountOut ok, but not USD-priced and never execution-ready
    expect(zeroed.quoteReady).toBe(true);
    expect(zeroed.priceUsdReady).toBe(false);
    expect(zeroed.executionReady).toBe(false);
    expect(zeroed.amountInUpstreamZero).toBe(true);
    expect(zeroed.note).toMatch(/amountInRequested|upstream|advisory|executionReady|priceUsdReady/i);

    const empty = normalizePulseSwapQuote(
      {
        success: true,
        data: {
          success: true,
          amountIn: "",
          amountOut: "99",
        },
      },
      {
        platform: "mixed",
        chainId: 369,
        fromToken: WPLS_ADDRESS,
        toToken: HEX_ADDRESS,
        slippage: 0.5,
        mode: "standard",
        requestAmountIn: "42",
      },
    );
    expect(empty.amountIn).toBe("42");
    expect(empty.amountInUpstream).toBe(""); // raw empty string preserved
    expect(empty.quoteReady).toBe(true);
    expect(empty.priceUsdReady).toBe(false);
    expect(empty.executionReady).toBe(false);
    expect(empty.amountInUpstreamZero).toBe(true);

    // Non-zero upstream still wins over request for amountIn field
    const upstreamWins = normalizePulseSwapQuote(
      {
        success: true,
        data: {
          success: true,
          amountIn: "777",
          amountOut: "1",
        },
      },
      {
        platform: "mixed",
        chainId: 369,
        fromToken: WPLS_ADDRESS,
        toToken: HEX_ADDRESS,
        slippage: 0.5,
        mode: "standard",
        requestAmountIn: "999",
      },
    );
    expect(upstreamWins.amountIn).toBe("777");
    expect(upstreamWins.amountInRequested).toBe("999");
    expect(upstreamWins.amountInUpstream).toBe("777");
    expect(upstreamWins.amountInUpstreamZero).toBe(false);
    expect(upstreamWins.executionReady).toBe(false);
  });

  it("normalizePulseSwapQuote does not invent quoteReady when amountOut is zero", () => {
    const data = normalizePulseSwapQuote(
      {
        success: true,
        data: {
          success: true,
          amountIn: "0",
          amountOut: "0",
        },
      },
      {
        platform: "mixed",
        chainId: 369,
        fromToken: WPLS_ADDRESS,
        toToken: HEX_ADDRESS,
        slippage: 0.5,
        mode: "standard",
        requestAmountIn: "1000",
      },
    );
    expect(data.amountIn).toBe("1000");
    expect(data.quoteReady).toBe(false);
  });

  it("normalizePulseSwapQuote attaches tx advisory warning when present", () => {
    const data = normalizePulseSwapQuote(
      {
        success: true,
        data: {
          success: true,
          amountIn: "1",
          amountOut: "2",
          tx: {
            from: "0xabc",
            to: "0xdef",
            data: "0xdead",
            value: "0x0",
          },
        },
      },
      {
        platform: "mixed",
        chainId: 369,
        fromToken: WPLS_ADDRESS,
        toToken: HEX_ADDRESS,
        slippage: 0.5,
        mode: "advanced",
        requestAmountIn: "1",
      },
    );
    expect(data.txAdvisory?.data).toBe("0xdead");
    expect(data.txAdvisory?.warning).toMatch(/does not broadcast|advisory/i);
  });
});

describe("PulseSwap soft-fail HTTP (shipped)", () => {
  it("getPulseSwapQuote soft-fails on validation (no network)", async () => {
    const result = await getPulseSwapQuote(baseConfig, {
      fromToken: WPLS_ADDRESS,
      toToken: WPLS_ADDRESS,
      amountIn: "1",
      platform: "mixed",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.source).toBe("pulseswap");
      expect(result.reason).toMatch(/differ|fromToken/i);
    }
  });

  it("getPulseSwapQuote soft-fails on HTTP 429", async () => {
    const result = await getPulseSwapQuote(
      baseConfig,
      {
        fromToken: WPLS_ADDRESS,
        toToken: HEX_ADDRESS,
        amountIn: "1000",
        platform: "mixed",
      },
      {
        fetchImpl: async () =>
          ({
            ok: false,
            status: 429,
            json: async () => ({ message: "rate" }),
          }) as Response,
      },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(429);
      expect(result.reason).toMatch(/rate limit/i);
    }
  });

  it("getPulseSwapQuote success path uses real body builder + normalizer", async () => {
    let posted: unknown;
    const result = await getPulseSwapQuote(
      baseConfig,
      {
        fromToken: WPLS_ADDRESS,
        toToken: HEX_ADDRESS,
        amountIn: "5000000000000000000",
        platform: "pulsex_v2",
        slippage: 1,
      },
      {
        fetchImpl: async (_url, init) => {
          posted = JSON.parse(String(init?.body ?? "{}"));
          return {
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              message: "OK",
              data: {
                success: true,
                quoteId: "live-fixture",
                amountIn: "5000000000000000000",
                amountOut: "12345",
                gasEstimate: 99_000,
              },
            }),
          } as Response;
        },
      },
    );
    expect(posted).toMatchObject({
      chainId: 369,
      platform: "pulsex_v2",
      fromToken: WPLS_ADDRESS,
      toToken: HEX_ADDRESS,
      amountIn: "5000000000000000000",
      slippage: 1,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.source).toBe("pulseswap");
      expect(result.data.amountOut).toBe("12345");
      expect(result.data.amountIn).toBe("5000000000000000000");
      expect(result.data.amountInRequested).toBe("5000000000000000000");
      expect(result.data.quoteReady).toBe(true);
      expect(result.advisory).toBe(true);
    }
  });

  it("getPulseSwapQuote echoes request amountIn when upstream returns 0", async () => {
    const requested = "2500000000000000000";
    const result = await getPulseSwapQuote(
      baseConfig,
      {
        fromToken: WPLS_ADDRESS,
        toToken: HEX_ADDRESS,
        amountIn: requested,
        platform: "mixed",
        slippage: 0.5,
      },
      {
        fetchImpl: async () =>
          ({
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              data: {
                success: true,
                quoteId: "zero-in-fixture",
                amountIn: "0",
                amountOut: "888",
                amountOutUSD: "0",
                gasEstimate: 50_000,
              },
            }),
          }) as Response,
      },
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.amountIn).toBe(requested);
      expect(result.data.amountInRequested).toBe(requested);
      expect(result.data.amountInUpstream).toBe("0");
      expect(result.data.amountOut).toBe("888");
      expect(result.data.quoteReady).toBe(true);
      expect(result.data.priceUsdReady).toBe(false);
      expect(result.data.executionReady).toBe(false);
      expect(result.data.amountInUpstreamZero).toBe(true);
      expect(result.advisory).toBe(true);
    }
  });

  it("getPulseSwapQuote soft-fails when outer success false", async () => {
    const result = await getPulseSwapQuote(
      baseConfig,
      {
        fromToken: WPLS_ADDRESS,
        toToken: HEX_ADDRESS,
        amountIn: "1",
        platform: "mixed",
      },
      {
        fetchImpl: async () =>
          ({
            ok: true,
            status: 200,
            json: async () => ({
              success: false,
              data: null,
              message: "Validation failed: bad",
            }),
          }) as Response,
      },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toMatch(/Validation failed/i);
    }
  });
});

// ── BlockScout soft helpers ──────────────────────────────────────────────

describe("BlockScout soft-fail helpers (shipped)", () => {
  it("getTokenOverviewSoft succeeds with partial v1 metadata", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("module=token") && url.includes("getToken")) {
          return {
            ok: true,
            json: async () => ({
              status: "1",
              message: "OK",
              result: {
                name: "HEX",
                symbol: "HEX",
                decimals: "8",
                totalSupply: "1000",
              },
            }),
          };
        }
        // v2 and holders fail
        return {
          ok: false,
          status: 500,
          json: async () => ({ message: "err" }),
          text: async () => "err",
        };
      }),
    );

    const result = await getTokenOverviewSoft(baseConfig, HEX_ADDRESS, {
      holderLimit: 5,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.source).toBe("blockscout");
      expect(result.data.symbol).toBe("HEX");
      expect(result.data.sourcesUsed).toContain("explorer_getToken");
      expect(result.data.note).toMatch(/BlockScout|scan\.pulsechain/i);
      expect(result.data).not.toHaveProperty("transfers_count");
    }
  });

  it("adds Ethereum holder labels and transfer count without changing the PulseChain holder shape", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/counters")) {
          return {
            ok: true,
            json: async () => ({ transfers_count: "42" }),
          };
        }
        if (url.includes("/holders")) {
          return {
            ok: true,
            json: async () => ({
              items: [
                {
                  address: {
                    hash: HEX_ADDRESS,
                    is_contract: true,
                    name: "HEX",
                    is_verified: true,
                  },
                  value: "7",
                },
              ],
            }),
          };
        }
        return {
          ok: false,
          status: 500,
          json: async () => ({ message: "err" }),
          text: async () => "err",
        };
      }),
    );
    const labeled = await getTokenOverviewSoft(baseConfig, HEX_ADDRESS, {
      holderLimit: 5,
      holderLabels: true,
      includeCounters: true,
    });
    expect(labeled.ok).toBe(true);
    if (labeled.ok) {
      expect(labeled.data.transfers_count).toBe("42");
      expect(labeled.data.topHolders[0]).toEqual({
        address: HEX_ADDRESS,
        value: "7",
        is_contract: true,
        name: "HEX",
        is_verified: true,
      });
      expect(labeled.data.sourcesUsed).toContain("explorer_v2_counters");
    }
    const plain = await getTokenOverviewSoft(baseConfig, HEX_ADDRESS, { holderLimit: 5 });
    expect(plain.ok).toBe(true);
    if (plain.ok) {
      expect(plain.data).not.toHaveProperty("transfers_count");
      expect(plain.data.topHolders[0]).toEqual({ address: HEX_ADDRESS, value: "7" });
    }
  });

  it("getTokenOverviewSoft soft-fails when all sources fail", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 503,
        json: async () => ({}),
        text: async () => "",
      })),
    );
    const result = await getTokenOverviewSoft(baseConfig, PLSX_ADDRESS);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.source).toBe("blockscout");
      expect(result.reason).toMatch(/failed/i);
    }
  });

  it("getContractAbiSoft parses verified ABI fixture", async () => {
    const abi = [
      {
        type: "function",
        name: "balanceOf",
        inputs: [{ name: "a", type: "address" }],
        outputs: [{ type: "uint256" }],
      },
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("action=getabi")) {
          return {
            ok: true,
            json: async () => ({
              status: "1",
              message: "OK",
              result: JSON.stringify(abi),
            }),
          };
        }
        if (url.includes("action=getsourcecode")) {
          return {
            ok: true,
            json: async () => ({
              status: "1",
              message: "OK",
              result: [
                {
                  ContractName: "WPLS",
                  CompilerVersion: "v0.5.0",
                  ABI: JSON.stringify(abi),
                },
              ],
            }),
          };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      }),
    );

    const result = await getContractAbiSoft(baseConfig, WPLS_ADDRESS);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.verified).toBe(true);
      expect(result.data.contractName).toBe("WPLS");
      expect(Array.isArray(result.data.abi)).toBe(true);
      expect(result.source).toBe("blockscout");
      expect(result.data).not.toHaveProperty("evmVersion");
      expect(result.data).not.toHaveProperty("optimizerRuns");
      expect(result.data).not.toHaveProperty("licenseType");
    }
  });

  it("adds EVM version, optimizer runs, and license only when asked", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("action=getsourcecode")) {
          return {
            ok: true,
            json: async () => ({
              status: "1",
              message: "OK",
              result: [
                {
                  ContractName: "Token",
                  CompilerVersion: "v0.8.20",
                  EVMVersion: "paris",
                  Runs: "0",
                  LicenseType: "",
                  ABI: "[]",
                },
              ],
            }),
          };
        }
        return {
          ok: true,
          json: async () => ({ status: "0", message: "not verified", result: "" }),
        };
      }),
    );
    const extended = await getContractAbiSoft(baseConfig, WPLS_ADDRESS, {
      extendedVerification: true,
    });
    expect(extended.ok).toBe(true);
    if (extended.ok) {
      expect(extended.data.evmVersion).toBe("paris");
      expect(extended.data.optimizerRuns).toBe("0");
      expect(extended.data.licenseType).toBeNull();
    }
  });

  it("getLogsSoft soft-fails on explorer error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          status: "0",
          message: "Something went wrong.",
          result: null,
        }),
      })),
    );
    const result = await getLogsSoft(baseConfig, {
      address: WPLS_ADDRESS,
      fromBlock: 1,
      toBlock: 2,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.source).toBe("blockscout");
    }
  });

  it("getLogsSoft sets truncated when returned logs hit offset", async () => {
    const offset = 3;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          status: "1",
          message: "OK",
          result: Array.from({ length: offset }, (_, i) => ({
            transactionHash: `0x${i}`,
          })),
        }),
      })),
    );
    const result = await getLogsSoft(baseConfig, {
      address: WPLS_ADDRESS,
      fromBlock: 10,
      toBlock: 20,
      page: 1,
      offset,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.logs).toHaveLength(offset);
      expect(result.data.truncated).toBe(true);
      expect(result.data.window).toEqual({
        fromBlock: 10,
        toBlock: 20,
        offset,
        page: 1,
      });
      expect(result.data.note).toMatch(/not full history/i);
    }
  });

  it("getLogsSoft sets truncated false when under offset", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          status: "1",
          message: "OK",
          result: [{ transactionHash: "0x1" }],
        }),
      })),
    );
    const result = await getLogsSoft(baseConfig, {
      address: WPLS_ADDRESS,
      offset: 50,
      page: 2,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.truncated).toBe(false);
      expect(result.data.window.offset).toBe(50);
      expect(result.data.window.page).toBe(2);
      expect(result.data.window.fromBlock).toBe(0);
      expect(result.data.window.toBlock).toBe("latest");
    }
  });
});

// ── Tool registration ────────────────────────────────────────────────────

describe("Tier A tool registration", () => {
  it("registers all Tier A tools under analytics", () => {
    const names: string[] = [];
    const server = {
      registerTool: (name: string) => {
        names.push(name);
      },
    };
    registerAllTools(server as never, baseConfig);
    const tierA = [
      "blockscout_token_overview",
      "blockscout_contract_abi",
      "blockscout_address_activity",
      "blockscout_event_logs",
      "defillama_pulsechain_tvl",
      "defillama_pulsechain_protocols",
      "pulseswap_quote",
      "piteas_quote",
      "piteas_prepare_swap",
      "switch_quote",
      "switch_prepare_swap",
    ];
    for (const n of tierA) {
      expect(names).toContain(n);
    }
    const meta = getRegisteredTools();
    for (const n of tierA) {
      const t = meta.find((m) => m.name === n);
      expect(t?.category).toBe("analytics");
      expect(t?.write).toBe(false);
    }
    // Research-only inventory (writes omitted)
    expect(meta.length).toBe(REGISTERED_TOOL_COUNT_RESEARCH_ONLY);
  });
});
