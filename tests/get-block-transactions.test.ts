/**
 * get_block must not treat a missing transactions field as an empty block.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  rpcBlockOmitsTransactions,
  transactionCountFromRpcBlock,
} from "../src/data/blockTransactions.js";
import {
  getActiveRpcUrl,
  getMultiRpcPool,
  getMultiRpcState,
  resetMultiRpcState,
  setMultiRpcFetch,
} from "../src/data/multiRpc.js";
import { getBlock, resetRpcClient } from "../src/data/rpc.js";
import { ethGetBlock, ethGetGasInfo } from "../src/tools/chain/ethereumReads.js";
import { RpcError } from "../src/utils/errors.js";
import { testAppConfig } from "./helpers/appConfig.js";

const HASH = `0x${"11".repeat(32)}`;
const PARENT = `0x${"22".repeat(32)}`;
const MINER = "0x0000000000000000000000000000000000000001";
const TX_A = `0x${"ab".repeat(32)}`;
const TX_B = `0x${"cd".repeat(32)}`;
const TX_C = `0x${"ef".repeat(32)}`;

const OMIT_URL = "https://omit-txs.example/rpc";
const OK_URL = "https://ok-txs.example/rpc";
const DOWN_URL = "https://down-txs.example/rpc";

afterEach(() => {
  resetRpcClient();
  resetMultiRpcState();
  setMultiRpcFetch(undefined);
  vi.restoreAllMocks();
});

function jsonRpc(result: unknown): Response {
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function header(
  transactions: unknown,
  options: { includeTransactions?: boolean; baseFeePerGas?: string | null } = {},
): Record<string, unknown> {
  const block: Record<string, unknown> = {
    number: "0x10",
    hash: HASH,
    parentHash: PARENT,
    timestamp: "0x65",
    miner: MINER,
    gasUsed: "0x5208",
    gasLimit: "0x1c9c380",
    baseFeePerGas:
      options.baseFeePerGas === undefined ? "0x3b9aca00" : options.baseFeePerGas,
  };
  if (options.includeTransactions !== false) {
    block.transactions = transactions;
  }
  return block;
}

function installPulseFetch(fetchMock: typeof fetch): void {
  resetRpcClient();
  setMultiRpcFetch(fetchMock);
}

function installEthereumFetch(fetchMock: typeof fetch): void {
  resetRpcClient();
  setMultiRpcFetch(fetchMock, "ethereum");
}

function rpcBody(init?: RequestInit): { method?: string; params?: unknown[] } {
  return JSON.parse(String(init?.body ?? "{}")) as {
    method?: string;
    params?: unknown[];
  };
}

describe("transaction count from a raw block", () => {
  it("returns the length of a hash array, including zero", () => {
    expect(transactionCountFromRpcBlock({ transactions: [TX_A, TX_B] })).toBe(2);
    expect(transactionCountFromRpcBlock({ transactions: [] })).toBe(0);
    expect(
      transactionCountFromRpcBlock({ transactions: [{ hash: TX_A }] }),
    ).toBe(1);
  });

  it("rejects a missing or non-array transactions field", () => {
    expect(() => transactionCountFromRpcBlock({ number: "0x10" })).toThrow(
      /for block 0x10[\s\S]*Refusing to report 0 transactions/,
    );
    for (const transactions of [null, 0, "0x0", { hash: TX_A }]) {
      expect(() =>
        transactionCountFromRpcBlock({ number: "0x10", transactions }),
      ).toThrow(/Refusing to report 0 transactions/);
    }
  });

  it("does not treat null or another method as an omitted block field", () => {
    expect(rpcBlockOmitsTransactions("eth_getBlockByNumber", null)).toBe(false);
    expect(rpcBlockOmitsTransactions("eth_blockNumber", { number: "0x1" })).toBe(
      false,
    );
    expect(
      rpcBlockOmitsTransactions("eth_getBlockByNumber", { transactions: [] }),
    ).toBe(false);
    expect(
      rpcBlockOmitsTransactions("eth_getBlockByNumber", { number: "0x10" }),
    ).toBe(true);
    expect(
      rpcBlockOmitsTransactions("eth_getBlockByHash", { transactions: 0 }),
    ).toBe(true);
  });
});

describe("getBlock transaction count", () => {
  it("returns the hash-array length and parsed header fields", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = rpcBody(init);
      expect(body.method).toBe("eth_getBlockByNumber");
      expect(body.params).toEqual(["0x10", false]);
      return jsonRpc(header([TX_A, TX_B]));
    });
    installPulseFetch(fetchMock as unknown as typeof fetch);
    const cfg = testAppConfig({ rpcUrl: OK_URL, rpcUrls: [OK_URL] });

    const block = await getBlock(cfg, 16n);

    expect(block).toEqual({
      number: "16",
      hash: HASH,
      timestamp: "101",
      parentHash: PARENT,
      miner: MINER,
      gasUsed: "21000",
      gasLimit: "30000000",
      baseFeePerGas: "1000000000",
      transactions: 2,
    });
  });

  it("returns 0 for an empty transactions array and does not try the next RPC", async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(String(input));
      const body = rpcBody(init);
      expect(body.params?.[0]).toBe("latest");
      return jsonRpc(header([], { baseFeePerGas: null }));
    });
    installPulseFetch(fetchMock as unknown as typeof fetch);
    const cfg = testAppConfig({
      rpcUrl: OMIT_URL,
      rpcUrls: [OMIT_URL, OK_URL],
    });

    const block = await getBlock(cfg, "latest");

    expect(block.transactions).toBe(0);
    expect(block.baseFeePerGas).toBeNull();
    expect(calls).toEqual([OMIT_URL]);
    expect(getActiveRpcUrl()).toBe(OMIT_URL);
  });

  it.each([
    ["missing", header(undefined, { includeTransactions: false })],
    ["null", header(null)],
    ["number", header(0)],
  ] as const)(
    "does not report 0 when transactions is %s",
    async (_label, payload) => {
      const fetchMock = vi.fn(async () => jsonRpc(payload));
      installPulseFetch(fetchMock as unknown as typeof fetch);
      const cfg = testAppConfig({ rpcUrl: OMIT_URL, rpcUrls: [OMIT_URL] });

      const error = await getBlock(cfg, 16n).then(
        () => {
          throw new Error("expected getBlock to fail");
        },
        (err: unknown) => err,
      );

      expect(error).toBeInstanceOf(RpcError);
      expect((error as Error).message).toMatch(
        /for block 0x10[\s\S]*Refusing to report 0 transactions/,
      );
      expect((error as Error).message).toMatch(/PULSECHAIN_RPC_URLS/);
      expect(getMultiRpcState()?.health.get(OMIT_URL)?.failures ?? 0).toBe(0);
      expect(getMultiRpcState()?.health.get(OMIT_URL)?.cooldownUntil).toBeUndefined();
    },
  );

  it("uses the next RPC when the first omits transactions and does not cool it down", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === OMIT_URL) {
        return jsonRpc(header(undefined, { includeTransactions: false }));
      }
      return jsonRpc(header([TX_A, TX_B]));
    });
    installPulseFetch(fetchMock as unknown as typeof fetch);
    const cfg = testAppConfig({
      rpcUrl: OMIT_URL,
      rpcUrls: [OMIT_URL, OK_URL],
    });

    const block = await getBlock(cfg, 16n);

    expect(block.transactions).toBe(2);
    expect(getActiveRpcUrl()).toBe(OK_URL);
    expect(getMultiRpcState()?.health.get(OMIT_URL)?.failures ?? 0).toBe(0);
    expect(getMultiRpcState()?.health.get(OMIT_URL)?.cooldownUntil).toBeUndefined();
  });

  it("does not fail over when the block is null", async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return jsonRpc(null);
    });
    installPulseFetch(fetchMock as unknown as typeof fetch);
    const cfg = testAppConfig({
      rpcUrl: OMIT_URL,
      rpcUrls: [OMIT_URL, OK_URL],
    });

    await expect(getBlock(cfg, 16n)).rejects.toThrow(/Block not found: 0x10/);
    expect(calls).toEqual([OMIT_URL]);
  });

  it("still fails over and cools down a real transport error", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === DOWN_URL) {
        throw new Error("connect ECONNREFUSED");
      }
      return jsonRpc(header([TX_A, TX_B, TX_C]));
    });
    installPulseFetch(fetchMock as unknown as typeof fetch);
    const cfg = testAppConfig({
      rpcUrl: DOWN_URL,
      rpcUrls: [DOWN_URL, OK_URL],
    });

    const block = await getBlock(cfg, 16n);

    expect(block.transactions).toBe(3);
    expect(getActiveRpcUrl()).toBe(OK_URL);
    expect(getMultiRpcState()?.health.get(DOWN_URL)?.failures).toBe(1);
    expect(getMultiRpcState()?.health.get(DOWN_URL)?.cooldownUntil).toBeTypeOf(
      "number",
    );
  });
});

describe("Ethereum get_block transaction count", () => {
  function ethConfig(urls: string[]) {
    return testAppConfig({
      ethereumRpcUrlsRaw: urls.join(","),
      ethereumConfigured: true,
    });
  }

  function ethFetch(
    blockFor: (url: string) => unknown,
  ): ReturnType<typeof vi.fn> {
    return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const body = rpcBody(init);
      if (body.method === "eth_chainId") return jsonRpc("0x1");
      if (body.method === "eth_getBlockByNumber") {
        return jsonRpc(blockFor(String(input)));
      }
      return jsonRpc(null);
    });
  }

  it("returns the hash-array length on the research path", async () => {
    const fetchMock = ethFetch(() => header([TX_A]));
    installEthereumFetch(fetchMock as unknown as typeof fetch);

    const block = await ethGetBlock(ethConfig([OK_URL]), "16");

    expect(block.transactions).toBe(1);
    expect(block.number).toBe("16");
    expect(block.chain).toBe("ethereum");
    expect(block.chainId).toBe(1);
    expect(block.researchOnly).toBe(true);
    expect(block.signing).toBe(false);
    expect(getMultiRpcState()).toBeNull();
  });

  it("does not report 0 when the Ethereum RPC omits transactions", async () => {
    const fetchMock = ethFetch(() =>
      header(undefined, { includeTransactions: false }),
    );
    installEthereumFetch(fetchMock as unknown as typeof fetch);

    const error = await ethGetBlock(ethConfig([OMIT_URL]), "16").then(
      () => {
        throw new Error("expected ethGetBlock to fail");
      },
      (err: unknown) => err,
    );

    expect(error).toBeInstanceOf(RpcError);
    expect((error as Error).message).toMatch(/Refusing to report 0 transactions/);
    expect((error as Error).message).toMatch(/ETHEREUM_RPC_URLS/);
    expect(
      getMultiRpcPool("ethereum")?.health.get(OMIT_URL)?.failures ?? 0,
    ).toBe(0);
  });

  it("uses the next Ethereum RPC when the first omits transactions", async () => {
    const fetchMock = ethFetch((url) =>
      url === OMIT_URL
        ? header(null)
        : header([TX_A, TX_B, TX_C]),
    );
    installEthereumFetch(fetchMock as unknown as typeof fetch);

    const block = await ethGetBlock(ethConfig([OMIT_URL, OK_URL]), "16");

    expect(block.transactions).toBe(3);
    expect(block.chain).toBe("ethereum");
    expect(block.signing).toBe(false);
    expect(getMultiRpcPool("ethereum")?.activeUrl).toBe(OK_URL);
    expect(
      getMultiRpcPool("ethereum")?.health.get(OMIT_URL)?.failures ?? 0,
    ).toBe(0);
    expect(getMultiRpcState()).toBeNull();
  });

  it("still reads the base fee when the block header omits transactions", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = rpcBody(init);
      if (body.method === "eth_chainId") return jsonRpc("0x1");
      if (body.method === "eth_getBlockByNumber") {
        return jsonRpc(header(undefined, { includeTransactions: false }));
      }
      if (body.method === "eth_gasPrice") return jsonRpc("0x3b9aca00");
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          error: { code: -32602, message: "invalid argument" },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    installEthereumFetch(fetchMock as unknown as typeof fetch);

    const gas = await ethGetGasInfo(ethConfig([OMIT_URL]));

    expect(gas.baseFeePerGas).toBe("1000000000");
    expect(gas.gasPriceWei).toBe("1000000000");
    expect(gas.chain).toBe("ethereum");
    expect(gas.signing).toBe(false);
    expect(getMultiRpcPool("ethereum")?.health.get(OMIT_URL)?.failures ?? 0).toBe(0);
  });
});
