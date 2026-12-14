/**
 * chain=ethereum on the swap-shaped research tools.
 * Omit chain and the PulseX subgraph path is unchanged.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";
import { FORK_WETH_ADDRESS } from "../src/constants.js";
import { resetDexScreenerSpacing } from "../src/data/dexscreener.js";
import { resetToolRegistry } from "../src/tools/define.js";
import {
  ethereumRecentActivity,
  ethereumSmartMoneyFeed,
  ethereumWalletRouterTxs,
} from "../src/tools/analytics/ethereumActivity.js";
import { registerAdvancedAnalyticsTools } from "../src/tools/analytics/advanced.js";

const AAA = "0x2222222222222222222222222222222222222222";
const PAIR = "0x1111111111111111111111111111111111111111";
const ROUTER = "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D";
const WALLET = "0x3333333333333333333333333333333333333333";

function pair(input: {
  volume?: number;
  buys?: number;
  pairAddress?: string;
}) {
  return {
    chainId: "ethereum",
    dexId: "uniswap",
    url: "https://dexscreener.com/ethereum/pair",
    pairAddress: input.pairAddress ?? PAIR,
    baseToken: { address: AAA, name: "Aaa", symbol: "AAA" },
    quoteToken: { address: FORK_WETH_ADDRESS, name: "WETH", symbol: "WETH" },
    ...(input.volume === undefined ? {} : { volume: { h24: input.volume } }),
    liquidity: { usd: 1000 },
    ...(input.buys === undefined ? {} : { txns: { h24: { buys: input.buys, sells: 1 } } }),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  resetDexScreenerSpacing();
  resetToolRegistry();
});

describe("ethereum swap-shaped research", () => {
  it("keeps pools above minUsd and does not invent swaps", async () => {
    vi.stubGlobal("fetch", async () => {
      return new Response(
        JSON.stringify([
          pair({ volume: 10_000, pairAddress: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }),
          pair({ volume: 10_001, pairAddress: PAIR }),
          pair({ pairAddress: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" }),
        ]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    const feed = await ethereumSmartMoneyFeed(loadConfig({}), { minUsd: 10_000, first: 10 });
    expect(feed.signing).toBe(false);
    expect(feed.swaps).toEqual([]);
    expect(feed.pools).toHaveLength(1);
    expect(feed.pools[0]?.pair_address).toBe(PAIR);
    expect(feed.pools[0]?.volume_usd_h24).toBe(10_001);
    expect(feed.pools[0]?.volume_usd_h1).toBeNull();
    expect(feed.pools[0]?.volume_usd_m5).toBeNull();
    expect(feed.pools[0]?.txns_m5).toBeNull();
    expect(feed.pools[0]?.price_change_m5).toBeNull();
    expect(feed.pools[0]?.labels).toBeNull();
    expect(feed.pools[0]?.liquidity_base).toBeNull();
    expect(feed.pools[0]?.liquidity_quote).toBeNull();
    expect(feed.pools[0]?.price_change_h24).toBeNull();
    expect(feed.pools[0]?.age_days).toBeNull();
    expect(feed.note).toMatch(/not PulseX/i);
    expect(feed.note).toMatch(/state-fork/);
    expect(JSON.stringify(feed.pools)).not.toMatch(/origin|display_symbol/);
  });

  it("leaves recent swaps empty and skips a missing volume when minUsd is set", async () => {
    vi.stubGlobal("fetch", async () => {
      return new Response(
        JSON.stringify([
          pair({ buys: 9, pairAddress: PAIR }),
          pair({ volume: 50, buys: 4, pairAddress: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }),
        ]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    const recent = await ethereumRecentActivity(loadConfig({}), {
      token: AAA,
      minUsd: 10,
      first: 10,
    });
    expect(recent.swaps).toEqual([]);
    expect(recent.activity).toHaveLength(1);
    expect(recent.activity[0]?.volume_usd_h24).toBe(50);
    expect(recent.activity[0]?.tx_count_h24).toBe(5);
    expect(recent.activity[0]?.txns_h1).toBeNull();
    expect(recent.activity[0]?.txns_m5).toBeNull();
    expect(recent.activity[0]?.volume_usd_h6).toBeNull();
    expect(recent.activity[0]?.liquidity_quote).toBeNull();
    expect(recent.activity[0]?.boosts_active).toBeNull();
    expect(recent.count).toBe(0);
    expect(recent.signing).toBe(false);
    expect(recent.filter.scope).toBe("token");
  });

  it("keeps published m5 windows, labels, and reserves and leaves a missing window null", async () => {
    vi.stubGlobal("fetch", async () => {
      return new Response(
        JSON.stringify([
          {
            ...pair({ volume: 20, buys: 2, pairAddress: PAIR }),
            labels: ["v2"],
            priceChange: { m5: 0.5, h1: 1 },
            volume: { h24: 20, m5: 3 },
            liquidity: { usd: 1000, base: 8, quote: 2 },
            boosts: { active: 4 },
            txns: { h24: { buys: 2, sells: 1 }, m5: { buys: 1, sells: 1 } },
          },
        ]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    const recent = await ethereumRecentActivity(loadConfig({}), { token: AAA, first: 5 });
    expect(recent.swaps).toEqual([]);
    expect(recent.activity[0]?.volume_usd_m5).toBe(3);
    expect(recent.activity[0]?.txns_m5).toEqual({ buys: 1, sells: 1 });
    expect(recent.activity[0]?.price_change_m5).toBe(0.5);
    expect(recent.activity[0]?.price_change_h1).toBe(1);
    expect(recent.activity[0]?.price_change_h6).toBeNull();
    expect(recent.activity[0]?.labels).toEqual(["v2"]);
    expect(recent.activity[0]?.liquidity_base).toBe(8);
    expect(recent.activity[0]?.liquidity_quote).toBe(2);
    expect(recent.activity[0]?.boosts_active).toBe(4);
    expect(recent.signing).toBe(false);
  });

  it("does not score a failed DexScreener read as zero activity", async () => {
    vi.stubGlobal(
      "fetch",
      async () => new Response("nope", { status: 503 }),
    );
    const recent = await ethereumRecentActivity(loadConfig({}), { first: 5 });
    expect(recent.activity).toEqual([]);
    expect(recent.swaps).toEqual([]);
    expect(recent.source_error).toMatch(/503/);
    expect(recent.note).toMatch(/not scored as zero/);
  });

  it("keeps failed router transactions and omits other venues", async () => {
    const sushi = "0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F";
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      expect(url).toMatch(/eth\.blockscout\.com/);
      expect(url).toMatch(/action=txlist/);
      return new Response(
        JSON.stringify({
          status: "1",
          message: "OK",
          result: [
            {
              hash: "0xabc",
              from: WALLET,
              to: ROUTER,
              value: "1000000000000000000",
              timeStamp: "10",
              isError: "1",
              input: "0x38ed173900",
            },
            {
              hash: "0xdef",
              from: WALLET,
              to: AAA,
              value: "1",
              timeStamp: "9",
              isError: "0",
              input: "0x",
            },
            {
              hash: "0x123",
              from: WALLET,
              to: "0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45",
              value: "0",
              timeStamp: "8",
              isError: "0",
              input: "0x5ae401dc",
            },
            {
              hash: "0x456",
              from: WALLET,
              to: sushi,
              value: "0",
              timeStamp: "7",
              isError: "0",
              input: "0x38ed173900",
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    const rows = await ethereumWalletRouterTxs(loadConfig({}), {
      address: WALLET,
      first: 10,
    });
    expect(rows.signing).toBe(false);
    expect(rows.count).toBe(3);
    expect(rows.routers.some((row) => row.name === "SushiSwap V2 Router")).toBe(true);
    expect(rows.routers.some((row) => row.name === "1inch Aggregation Router V6")).toBe(true);
    expect(rows.routers.some((row) => row.name === "0x Exchange Proxy")).toBe(true);
    expect(rows.routers.some((row) => row.name === "Paraswap Augustus V6")).toBe(true);
    expect(rows.swaps[0]?.failed).toBe(true);
    expect(rows.swaps[0]?.router).toBe("Uniswap V2 Router02");
    expect(rows.swaps[0]?.valueEth).toBe("1");
    expect(rows.swaps[0]?.selector).toBe("0x38ed1739");
    expect(rows.swaps[1]?.failed).toBe(false);
    expect(rows.swaps[2]?.router).toBe("SushiSwap V2 Router");
    expect(rows.swaps.map((row) => row.hash)).not.toContain("0xdef");
    expect(rows.note).toMatch(/Uniswap, SushiSwap, 1inch, 0x, or Paraswap/);
    expect(rows.note).toMatch(/not treated as zero activity/);
    expect(rows.note).toMatch(/not proof of a filled swap/i);
    expect(rows.method).toMatch(/Uniswap, SushiSwap, 1inch, 0x, and Paraswap/);
  });

  it("does not score an explorer failure as zero router activity", async () => {
    vi.stubGlobal("fetch", async () => new Response("nope", { status: 503 }));
    const rows = await ethereumWalletRouterTxs(loadConfig({}), { address: WALLET });
    expect(rows.swaps).toEqual([]);
    expect(rows.source_error).toMatch(/503/);
    expect(rows.note).toMatch(/not scored as zero/);
  });

  it("leaves the PulseX wallet path in place when chain is omitted", async () => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      seen.push(String(input));
      const payload = {
        data: {
          asSender: [{ id: "s1", timestamp: "1", sender: WALLET, to: AAA }],
          asTo: [],
        },
      };
      return {
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        text: async () => JSON.stringify(payload),
        json: async () => payload,
      };
    });
    const handlers = new Map<string, (args: Record<string, unknown>) => Promise<{
      content: Array<{ text: string }>;
    }>>();
    const server = {
      registerTool: (name: string, ...rest: unknown[]) => {
        const cb = rest[rest.length - 1];
        if (typeof cb === "function") handlers.set(name, cb as never);
      },
    };
    registerAdvancedAnalyticsTools(server as never, loadConfig({}));
    const pulse = await handlers.get("get_wallet_swaps")!({ address: WALLET, first: 5 });
    const pulseBody = JSON.parse(pulse.content[0]!.text) as {
      data?: { method?: string; chain?: string };
    };
    expect(pulseBody.data?.method).toContain("sender or to");
    expect(pulseBody.data?.chain).toBeUndefined();
    expect(seen.some((url) => url.includes("graph"))).toBe(true);

    seen.length = 0;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      seen.push(String(input));
      return new Response(
        JSON.stringify({ status: "1", message: "OK", result: [] }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    const eth = await handlers.get("get_wallet_swaps")!({
      address: WALLET,
      first: 5,
      chain: "ethereum",
    });
    const ethBody = JSON.parse(eth.content[0]!.text) as {
      data?: { chain?: string; signing?: boolean; method?: string };
    };
    expect(ethBody.data?.chain).toBe("ethereum");
    expect(ethBody.data?.signing).toBe(false);
    expect(ethBody.data?.method).toMatch(/Not PulseX/);
    expect(seen.some((url) => url.includes("graph.pulsechain.com"))).toBe(false);
    expect(seen.some((url) => url.includes("eth.blockscout.com"))).toBe(true);
  });

  it("rejects quotes together with a token filter and on a PulseChain call", async () => {
    const handlers = new Map<string, (args: Record<string, unknown>) => Promise<{
      content: Array<{ text: string }>;
    }>>();
    const server = {
      registerTool: (name: string, ...rest: unknown[]) => {
        const cb = rest[rest.length - 1];
        if (typeof cb === "function") handlers.set(name, cb as never);
      },
    };
    registerAdvancedAnalyticsTools(server as never, loadConfig({}));
    const mixed = await handlers.get("get_recent_swaps")!({
      chain: "ethereum",
      token: AAA,
      quotes: "major",
    });
    const mixedBody = JSON.parse(mixed.content[0]!.text) as { ok: boolean; error?: string };
    expect(mixedBody.ok).toBe(false);
    expect(mixedBody.error).toMatch(/quotes cannot be combined/);
    const pulse = await handlers.get("get_smart_money_feed")!({ quotes: "weth" });
    const pulseBody = JSON.parse(pulse.content[0]!.text) as { ok: boolean; error?: string };
    expect(pulseBody.ok).toBe(false);
    expect(pulseBody.error).toMatch(/chain="ethereum"/);
  });
});
