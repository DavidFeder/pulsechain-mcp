/**
 * chain=ethereum on the swap-shaped research tools.
 * Omit chain and the PulseX subgraph path is unchanged.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  encodeAbiParameters,
  encodeFunctionData,
  encodeFunctionResult,
  getAddress,
  numberToHex,
  pad,
  type Hex,
} from "viem";
import { loadConfig } from "../src/config.js";
import { FORK_WETH_ADDRESS } from "../src/constants.js";
import { resetDexScreenerSpacing } from "../src/data/dexscreener.js";
import {
  ETH_SWAP_LOG_BLOCKS,
  ETHEREUM_V2_SWAP_TOPIC,
  ETHEREUM_V3_SWAP_TOPIC,
  decodeEthereumSwapLog,
} from "../src/data/ethereumSwapLogs.js";
import { resetMultiRpcState } from "../src/data/multiRpc.js";
import { resetRpcClient } from "../src/data/rpc.js";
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

const TOKEN0 = getAddress("0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48");
const TOKEN1 = getAddress("0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2");
const TX_OK = `0x${"22".repeat(32)}` as Hex;
const TX_FAIL = `0x${"11".repeat(32)}` as Hex;
const TX_MULTI = `0x${"33".repeat(32)}` as Hex;

const PAIR_TOKEN_ABI = [
  {
    type: "function",
    name: "token0",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "token1",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
] as const;

const TOKEN0_SELECTOR = encodeFunctionData({
  abi: PAIR_TOKEN_ABI,
  functionName: "token0",
});
const TOKEN1_SELECTOR = encodeFunctionData({
  abi: PAIR_TOKEN_ABI,
  functionName: "token1",
});
const GET_RESERVES_SELECTOR = "0x0902f1ac";

function jsonRpc(result: unknown): Response {
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function tokenWord(name: "token0" | "token1", address: string): Hex {
  return encodeFunctionResult({
    abi: PAIR_TOKEN_ABI,
    functionName: name,
    result: getAddress(address),
  });
}

function v2Data(amounts: [bigint, bigint, bigint, bigint]): Hex {
  return encodeAbiParameters(
    [
      { type: "uint256" },
      { type: "uint256" },
      { type: "uint256" },
      { type: "uint256" },
    ],
    amounts,
  );
}

function rpcLog(input: {
  address: string;
  topic0: Hex;
  data: Hex;
  logIndex?: Hex;
  transactionHash?: Hex;
}) {
  return {
    address: input.address,
    topics: [
      input.topic0,
      pad("0x2222222222222222222222222222222222222222"),
      pad(WALLET),
    ],
    data: input.data,
    blockNumber: numberToHex(250n),
    transactionHash: input.transactionHash ?? TX_OK,
    logIndex: input.logIndex ?? "0x1",
    transactionIndex: "0x0",
    blockHash: `0x${"11".repeat(32)}`,
    removed: false,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  resetDexScreenerSpacing();
  resetRpcClient();
  resetMultiRpcState();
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
    expect(rows.swaps[0]?.pair).toBeNull();
    expect(rows.swaps[0]?.tokens).toBeNull();
    expect(rows.swaps[0]?.amounts).toBeNull();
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

describe("ethereum swap log decode", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    resetDexScreenerSpacing();
    resetRpcClient();
    resetMultiRpcState();
    resetToolRegistry();
  });

  it("decodes v2 amounts from the log and does not add v3 fields", () => {
    const row = decodeEthereumSwapLog({
      address: PAIR,
      topics: [
        ETHEREUM_V2_SWAP_TOPIC,
        pad("0x2222222222222222222222222222222222222222"),
        pad(WALLET),
      ],
      data: v2Data([1000n, 0n, 0n, 2000n]),
      blockNumber: 250n,
      transactionHash: TX_OK,
      logIndex: 1,
    });
    expect(row?.kind).toBe("v2");
    expect(row?.pair).toBe(getAddress(PAIR));
    expect(row?.tokens).toBeNull();
    expect(row?.amounts).toEqual({
      amount0In: "1000",
      amount1In: "0",
      amount0Out: "0",
      amount1Out: "2000",
    });
    expect(row?.amounts).not.toHaveProperty("amount0");
    expect(row?.amounts).not.toHaveProperty("amountUSD");
  });

  it("decodes signed v3 amounts and does not invent v2 fields", () => {
    const row = decodeEthereumSwapLog({
      address: PAIR,
      topics: [
        ETHEREUM_V3_SWAP_TOPIC,
        pad("0x2222222222222222222222222222222222222222"),
        pad(WALLET),
      ],
      data: encodeAbiParameters(
        [
          { type: "int256" },
          { type: "int256" },
          { type: "uint160" },
          { type: "uint128" },
          { type: "int24" },
        ],
        [-1000n, 5n, 1n, 1n, -2],
      ),
      blockNumber: 250n,
      transactionHash: TX_OK,
      logIndex: 2,
    });
    expect(row?.kind).toBe("v3");
    expect(row?.amounts).toEqual({ amount0: "-1000", amount1: "5" });
    expect(row?.amounts).not.toHaveProperty("amount0In");
    expect(row?.amounts).not.toHaveProperty("amount0Out");
  });

  it("drops a log that is not a v2 or v3 Swap", () => {
    expect(
      decodeEthereumSwapLog({
        address: PAIR,
        topics: ["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef"],
        data: "0x",
      }),
    ).toBeNull();
    expect(
      decodeEthereumSwapLog({
        address: PAIR,
        topics: [ETHEREUM_V2_SWAP_TOPIC],
        data: "0x01",
      }),
    ).toBeNull();
  });

  it("does not call getReserves or build a transaction", () => {
    const src = readFileSync("src/data/ethereumSwapLogs.ts", "utf8");
    expect(src).not.toMatch(/name:\s*"getReserves"|functionName:\s*"getReserves"/);
    expect(src).not.toMatch(/signTransaction|prepareSwap|relayTokens|executeSignatures/);
  });

  it("fills pair, tokens, and amounts from a short Swap-log window", async () => {
    const calls: Array<{ method?: string; params?: unknown[] }> = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("dexscreener.com")) {
        return new Response(JSON.stringify([pair({ volume: 50, buys: 4 })]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      const body = JSON.parse(String(init?.body)) as { method?: string; params?: unknown[] };
      calls.push(body);
      if (body.method === "eth_chainId") return jsonRpc("0x1");
      if (body.method === "eth_blockNumber") return jsonRpc(numberToHex(256n));
      if (body.method === "eth_getLogs") {
        const filter = body.params?.[0] as {
          address?: string | string[];
          fromBlock?: string;
          toBlock?: string;
          topics?: string[][];
        };
        expect(BigInt(filter.toBlock ?? 0) - BigInt(filter.fromBlock ?? 0)).toBe(
          BigInt(ETH_SWAP_LOG_BLOCKS - 1),
        );
        expect(filter.topics?.[0]).toEqual(
          expect.arrayContaining([ETHEREUM_V2_SWAP_TOPIC, ETHEREUM_V3_SWAP_TOPIC]),
        );
        const addresses = Array.isArray(filter.address) ? filter.address : [filter.address];
        expect(addresses.map((item) => item?.toLowerCase())).toContain(PAIR.toLowerCase());
        return jsonRpc([
          rpcLog({
            address: getAddress(PAIR),
            topic0: ETHEREUM_V2_SWAP_TOPIC,
            data: v2Data([1000n, 0n, 0n, 2000n]),
          }),
          {
            ...rpcLog({
              address: getAddress(PAIR),
              topic0: "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef" as Hex,
              data: "0x",
              logIndex: "0x2",
            }),
          },
        ]);
      }
      if (body.method === "eth_call") {
        const data = String((body.params?.[0] as { data?: string } | undefined)?.data ?? "");
        expect(data.startsWith(GET_RESERVES_SELECTOR)).toBe(false);
        if (data.startsWith(TOKEN0_SELECTOR)) return jsonRpc(tokenWord("token0", TOKEN0));
        if (data.startsWith(TOKEN1_SELECTOR)) return jsonRpc(tokenWord("token1", TOKEN1));
        return jsonRpc("0x");
      }
      return jsonRpc(null);
    });
    const recent = await ethereumRecentActivity(loadConfig({}), { token: AAA, first: 5 });
    expect(recent.signing).toBe(false);
    expect(recent.activity).toHaveLength(1);
    expect(recent.swaps).toHaveLength(1);
    expect(recent.count).toBe(1);
    expect(recent.swap_log_error).toBeNull();
    expect(recent.swap_window.blocks).toBe(ETH_SWAP_LOG_BLOCKS);
    expect(recent.swap_window.pairsQueried).toBe(1);
    expect(recent.swap_window.truncated).toBe(false);
    const swap = recent.swaps[0];
    expect(swap?.pair).toBe(getAddress(PAIR));
    expect(swap?.tokens).toEqual({ token0: TOKEN0, token1: TOKEN1 });
    expect(swap?.tokens?.token0).not.toBe(AAA);
    expect(swap?.amounts).toEqual({
      amount0In: "1000",
      amount1In: "0",
      amount0Out: "0",
      amount1Out: "2000",
    });
    expect(swap?.kind).toBe("v2");
    expect(JSON.stringify(recent.swaps)).not.toMatch(/amountUSD|getReserves/);
    expect(calls.some((call) => call.method === "eth_getLogs")).toBe(true);
  });

  it("leaves swaps empty when the log window has no rows", async () => {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes("dexscreener.com")) {
        return new Response(JSON.stringify([pair({ volume: 50, buys: 4 })]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      const body = JSON.parse(String(init?.body)) as { method?: string };
      if (body.method === "eth_chainId") return jsonRpc("0x1");
      if (body.method === "eth_blockNumber") return jsonRpc(numberToHex(256n));
      if (body.method === "eth_getLogs") return jsonRpc([]);
      return jsonRpc("0x");
    });
    const recent = await ethereumRecentActivity(loadConfig({}), { token: AAA, first: 5 });
    expect(recent.activity).toHaveLength(1);
    expect(recent.swaps).toEqual([]);
    expect(recent.count).toBe(0);
    expect(recent.swap_log_error).toBeNull();
    expect(recent.swap_window.blocks).toBe(ETH_SWAP_LOG_BLOCKS);
    expect(recent.note).toMatch(/empty window stays empty/i);
  });

  it("keeps pair activity when the Swap log read fails and does not invent swaps", async () => {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      if (String(input).includes("dexscreener.com")) {
        return new Response(JSON.stringify([pair({ volume: 50, buys: 4 })]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("nope", { status: 503 });
    });
    const recent = await ethereumRecentActivity(loadConfig({}), { token: AAA, first: 5 });
    expect(recent.activity).toHaveLength(1);
    expect(recent.swaps).toEqual([]);
    expect(recent.swap_log_error).toMatch(/503/);
    expect(recent.note).toMatch(/not scored as zero/);
  });

  it("leaves tokens null when the pair token views revert", async () => {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes("dexscreener.com")) {
        return new Response(JSON.stringify([pair({ volume: 50, buys: 4 })]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      const body = JSON.parse(String(init?.body)) as {
        method?: string;
        params?: Array<{ data?: string }>;
      };
      if (body.method === "eth_chainId") return jsonRpc("0x1");
      if (body.method === "eth_blockNumber") return jsonRpc(numberToHex(256n));
      if (body.method === "eth_getLogs") {
        return jsonRpc([
          rpcLog({
            address: getAddress(PAIR),
            topic0: ETHEREUM_V2_SWAP_TOPIC,
            data: v2Data([4n, 0n, 0n, 9n]),
          }),
        ]);
      }
      if (body.method === "eth_call") {
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            error: { code: 3, message: "execution reverted" },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return jsonRpc(null);
    });
    const recent = await ethereumRecentActivity(loadConfig({}), { token: AAA, first: 5 });
    expect(recent.swaps).toHaveLength(1);
    expect(recent.swaps[0]?.tokens).toBeNull();
    expect(recent.swaps[0]?.amounts?.amount0In).toBe("4");
    expect(recent.swaps[0]?.amounts?.amount1Out).toBe("9");
    expect(JSON.stringify(recent.swaps[0]?.tokens)).not.toMatch(/0x0000000000000000000000000000000000000000/);
  });

  it("fills one wallet swap from the receipt and keeps a failed router row", async () => {
    const receipts: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("eth.blockscout.com")) {
        return new Response(
          JSON.stringify({
            status: "1",
            message: "OK",
            result: [
              {
                hash: TX_FAIL,
                from: WALLET,
                to: ROUTER,
                value: "1",
                timeStamp: "10",
                isError: "1",
                input: "0x38ed173900",
              },
              {
                hash: TX_OK,
                from: WALLET,
                to: ROUTER,
                value: "0",
                timeStamp: "9",
                isError: "0",
                input: "0x38ed173900",
              },
              {
                hash: TX_MULTI,
                from: WALLET,
                to: AAA,
                value: "1",
                timeStamp: "8",
                isError: "0",
                input: "0x",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      const body = JSON.parse(String(init?.body)) as {
        method?: string;
        params?: unknown[];
      };
      if (body.method === "eth_chainId") return jsonRpc("0x1");
      if (body.method === "eth_getTransactionReceipt") {
        const hash = String(body.params?.[0] ?? "");
        receipts.push(hash.toLowerCase());
        expect(hash.toLowerCase()).not.toBe(TX_FAIL.toLowerCase());
        return jsonRpc({
          transactionHash: hash,
          status: "0x1",
          blockNumber: numberToHex(250n),
          blockHash: `0x${"11".repeat(32)}`,
          from: WALLET,
          to: ROUTER,
          gasUsed: "0x5208",
          cumulativeGasUsed: "0x5208",
          effectiveGasPrice: "0x1",
          contractAddress: null,
          logsBloom: `0x${"0".repeat(512)}`,
          type: "0x2",
          transactionIndex: "0x0",
          logs: [
            rpcLog({
              address: getAddress(PAIR),
              topic0: ETHEREUM_V2_SWAP_TOPIC,
              data: v2Data([8n, 0n, 0n, 3n]),
              transactionHash: hash as Hex,
            }),
          ],
        });
      }
      if (body.method === "eth_call") {
        const data = String((body.params?.[0] as { data?: string } | undefined)?.data ?? "");
        expect(data.startsWith(GET_RESERVES_SELECTOR)).toBe(false);
        if (data.startsWith(TOKEN0_SELECTOR)) return jsonRpc(tokenWord("token0", TOKEN0));
        if (data.startsWith(TOKEN1_SELECTOR)) return jsonRpc(tokenWord("token1", TOKEN1));
      }
      return jsonRpc(null);
    });
    const rows = await ethereumWalletRouterTxs(loadConfig({}), { address: WALLET, first: 10 });
    expect(rows.count).toBe(2);
    expect(rows.swaps.map((row) => row.hash).map((hash) => hash?.toLowerCase())).not.toContain(
      TX_MULTI.toLowerCase(),
    );
    const failed = rows.swaps.find((row) => row.failed);
    expect(failed?.pair).toBeNull();
    expect(failed?.tokens).toBeNull();
    expect(failed?.amounts).toBeNull();
    const filled = rows.swaps.find((row) => !row.failed);
    expect(filled?.pair).toBe(getAddress(PAIR));
    expect(filled?.tokens).toEqual({ token0: TOKEN0, token1: TOKEN1 });
    expect(filled?.amounts).toEqual({
      amount0In: "8",
      amount1In: "0",
      amount0Out: "0",
      amount1Out: "3",
    });
    expect(receipts).toEqual([TX_OK.toLowerCase()]);
    expect(rows.swap_log_error).toBeNull();
  });

  it("returns hops when one receipt has several Swap logs", async () => {
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes("eth.blockscout.com")) {
        return new Response(
          JSON.stringify({
            status: "1",
            message: "OK",
            result: [
              {
                hash: TX_MULTI,
                from: WALLET,
                to: ROUTER,
                value: "0",
                timeStamp: "9",
                isError: "0",
                input: "0x38ed173900",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      const body = JSON.parse(String(init?.body)) as { method?: string; params?: unknown[] };
      if (body.method === "eth_chainId") return jsonRpc("0x1");
      if (body.method === "eth_getTransactionReceipt") {
        return jsonRpc({
          transactionHash: TX_MULTI,
          status: "0x1",
          blockNumber: numberToHex(250n),
          blockHash: `0x${"11".repeat(32)}`,
          from: WALLET,
          to: ROUTER,
          gasUsed: "0x5208",
          cumulativeGasUsed: "0x5208",
          effectiveGasPrice: "0x1",
          contractAddress: null,
          logsBloom: `0x${"0".repeat(512)}`,
          type: "0x2",
          transactionIndex: "0x0",
          logs: [
            rpcLog({
              address: getAddress(PAIR),
              topic0: ETHEREUM_V2_SWAP_TOPIC,
              data: v2Data([1n, 0n, 0n, 2n]),
              logIndex: "0x1",
              transactionHash: TX_MULTI,
            }),
            rpcLog({
              address: getAddress(AAA),
              topic0: ETHEREUM_V3_SWAP_TOPIC,
              data: encodeAbiParameters(
                [
                  { type: "int256" },
                  { type: "int256" },
                  { type: "uint160" },
                  { type: "uint128" },
                  { type: "int24" },
                ],
                [-4n, 7n, 1n, 1n, 1],
              ),
              logIndex: "0x2",
              transactionHash: TX_MULTI,
            }),
          ],
        });
      }
      if (body.method === "eth_call") {
        const data = String((body.params?.[0] as { data?: string } | undefined)?.data ?? "");
        if (data.startsWith(TOKEN0_SELECTOR)) return jsonRpc(tokenWord("token0", TOKEN0));
        if (data.startsWith(TOKEN1_SELECTOR)) return jsonRpc(tokenWord("token1", TOKEN1));
      }
      return jsonRpc(null);
    });
    const rows = await ethereumWalletRouterTxs(loadConfig({}), { address: WALLET, first: 5 });
    expect(rows.swaps).toHaveLength(1);
    expect(rows.swaps[0]?.pair).toBeNull();
    expect(rows.swaps[0]?.tokens).toBeNull();
    expect(rows.swaps[0]?.amounts).toBeNull();
    expect(rows.swaps[0]?.hops).toHaveLength(2);
    expect(rows.swaps[0]?.hops?.[0]?.kind).toBe("v2");
    expect(rows.swaps[0]?.hops?.[0]?.pair).toBe(getAddress(PAIR));
    expect(rows.swaps[0]?.hops?.[1]?.kind).toBe("v3");
    expect(rows.swaps[0]?.hops?.[1]?.amounts).toEqual({ amount0: "-4", amount1: "7" });
    expect(rows.swaps[0]?.hops?.[1]?.amounts).not.toHaveProperty("amount0In");
  });

  it("leaves the PulseX recent-swap path unchanged when chain is omitted", async () => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      seen.push(String(input));
      const payload = { data: { swaps: [{ id: "s1", timestamp: "1" }] } };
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
    const pulse = await handlers.get("get_recent_swaps")!({ first: 5 });
    const pulseBody = JSON.parse(pulse.content[0]!.text) as {
      data?: { method?: string; chain?: string; swap_window?: unknown };
    };
    expect(pulseBody.data?.chain).toBeUndefined();
    expect(pulseBody.data?.swap_window).toBeUndefined();
    expect(pulseBody.data?.method).toMatch(/PulseX subgraph/);
    expect(seen.some((url) => url.includes("publicnode"))).toBe(false);
    expect(seen.some((url) => url.includes("eth_getLogs"))).toBe(false);
  });
});
