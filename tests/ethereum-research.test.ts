/**
 * Optional Ethereum mainnet research reads.
 * PulseChain defaults and the wallet surface stay on their existing path.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  ethereumReadTargets,
  loadConfig,
  resolveEthereumRpcUrls,
} from "../src/config.js";
import {
  DEFAULT_ETHEREUM_EXPLORER_API,
  DEFAULT_ETHEREUM_RPC_URLS,
  DEFAULT_RPC_URLS,
  EHEX_ADDRESS,
  FORK_DAI_ADDRESS,
  HEX_ADDRESS,
  tokenLabelFields,
} from "../src/constants.js";
import { getAccountTokenTransfers } from "../src/data/explorer.js";
import {
  ethereumSameAddressFields,
  resolveEthereumToken,
} from "../src/data/researchChain.js";
import {
  getMultiRpcPool,
  getMultiRpcState,
  resetMultiRpcState,
  setMultiRpcFetch,
} from "../src/data/multiRpc.js";
import { resetRpcClient } from "../src/data/rpc.js";
import { resetToolRegistry } from "../src/tools/define.js";
import { registerAllTools } from "../src/tools/registry.js";
import {
  ethGetBalance,
  ethGetTokenBalance,
  ethGetTransactionHistory,
} from "../src/tools/chain/ethereumReads.js";
import { ConfigError, ExplorerError } from "../src/utils/errors.js";
import { stripSecrets } from "../src/utils/safety.js";
import { testAppConfig } from "./helpers/appConfig.js";
import { WALLET_WRITE_TOOL_NAMES } from "./helpers/toolInventory.js";

const OWNER = "0x0000000000000000000000000000000000000001";
const HEX = HEX_ADDRESS;

function jsonRpc(result: unknown): Response {
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => {
  resetRpcClient();
  resetMultiRpcState();
  resetToolRegistry();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Ethereum config does not change PulseChain resolution", () => {
  it("leaves PulseChain defaults alone when no ETHEREUM_* vars are set", () => {
    const cfg = loadConfig({});
    expect(cfg.ethereumConfigured).toBe(false);
    expect(cfg.rpcUrls).toEqual([...DEFAULT_RPC_URLS]);
    expect(cfg.explorerApi).toBe("https://api.scan.pulsechain.com/api");
    const targets = ethereumReadTargets(cfg);
    expect(targets.rpcUrls).toEqual([...DEFAULT_ETHEREUM_RPC_URLS]);
    expect(targets.explorerApi).toBe(DEFAULT_ETHEREUM_EXPLORER_API);
    expect(targets.explorerApiKey).toBeUndefined();
    expect(cfg.rpcUrls).toEqual([...DEFAULT_RPC_URLS]);
  });

  it("prepends ETHEREUM_RPC_URL and keeps the PulseChain list", () => {
    const cfg = loadConfig({
      PULSECHAIN_RPC_URLS: "https://rpc.pulsechain.com",
      ETHEREUM_RPC_URLS: "https://eth-a.example,https://eth-b.example",
      ETHEREUM_RPC_URL: "https://eth-first.example",
      ETHEREUM_EXPLORER_API: "https://eth.blockscout.com/api",
    });
    expect(cfg.ethereumConfigured).toBe(true);
    expect(cfg.rpcUrls).toEqual(["https://rpc.pulsechain.com"]);
    expect(ethereumReadTargets(cfg).rpcUrls).toEqual([
      "https://eth-first.example",
      "https://eth-a.example",
      "https://eth-b.example",
    ]);
  });

  it("rejects a bad Ethereum URL without touching PulseChain parsing", () => {
    expect(() => loadConfig({ ETHEREUM_RPC_URL: "not-a-url" })).toThrow(
      ConfigError,
    );
    expect(() => loadConfig({ ETHEREUM_RPC_URL: "not-a-url" })).toThrow(
      /ETHEREUM_RPC_URL/,
    );
    expect(
      resolveEthereumRpcUrls({ useDefaults: true }).slice(),
    ).toEqual([...DEFAULT_ETHEREUM_RPC_URLS]);
  });
});

describe("same-address notes", () => {
  it("compares Ethereum HEX with pHEX and eHEX", () => {
    const fields = ethereumSameAddressFields(HEX);
    const comparison = fields.same_address_comparison as {
      pulsechain_state_fork_label: string;
      pulsechain_bridged_label: string;
      guidance: string;
    };
    expect(comparison.pulsechain_state_fork_label).toBe("pHEX");
    expect(comparison.pulsechain_bridged_label).toBe("eHEX");
    expect(comparison.guidance).toMatch(/preferred HEX/);
    expect(comparison.guidance).toMatch(/e\* = bridged/);
    expect(fields.signing).toBe(false);
  });

  it("resolves Ethereum originals and rejects PulseChain e*/p* symbols", () => {
    expect(resolveEthereumToken("DAI").address).toBe(FORK_DAI_ADDRESS);
    expect(resolveEthereumToken("HEX").address.toLowerCase()).toBe(
      HEX.toLowerCase(),
    );
    expect(resolveEthereumToken(EHEX_ADDRESS).address).toBe(EHEX_ADDRESS);
    expect(() => resolveEthereumToken("EHEX")).toThrow(/PulseChain/);
    expect(() => resolveEthereumToken("WPLS")).toThrow(/PulseChain/);
    expect(() => resolveEthereumToken("pHEX")).toThrow(/pHEX|PulseChain/i);
  });

  it("does not add Ethereum comparison fields to PulseChain token labels", () => {
    const label = tokenLabelFields(HEX);
    expect(label).not.toHaveProperty("same_address_comparison");
    expect(label?.is_phex).toBe(true);
    expect(label?.ehex_address).toBe(EHEX_ADDRESS);
  });
});

describe("Ethereum reads use a separate RPC pool", () => {
  it("reads ETH from the Ethereum list and leaves PulseChain state empty", async () => {
    const urls: string[] = [];
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        urls.push(String(input));
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          method?: string;
        };
        if (body.method === "eth_chainId") return jsonRpc("0x1");
        if (body.method === "eth_getBalance") return jsonRpc("0xde0b6b3a7640000");
        return jsonRpc("0x0");
      },
    );
    resetRpcClient();
    setMultiRpcFetch(fetchMock as unknown as typeof fetch, "ethereum");
    const cfg = testAppConfig();
    const balance = await ethGetBalance(cfg, OWNER);
    expect(balance.symbol).toBe("ETH");
    expect(balance.balanceEth).toBe("1");
    expect(balance).not.toHaveProperty("balancePls");
    expect(balance.chainId).toBe(1);
    expect(balance.signing).toBe(false);
    expect(urls.some((url) => url.includes("ethereum-rpc.publicnode.com"))).toBe(
      true,
    );
    expect(urls.some((url) => url.includes("rpc.pulsechain.com"))).toBe(false);
    expect(getMultiRpcState()).toBeNull();
    expect(getMultiRpcPool("ethereum")?.urls[0]).toBe(
      "https://ethereum-rpc.publicnode.com",
    );
  });

  it("refuses an Ethereum RPC that is not chain id 1", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as { method?: string };
      if (body.method === "eth_chainId") return jsonRpc("0x171");
      return jsonRpc("0x0");
    });
    resetRpcClient();
    setMultiRpcFetch(fetchMock as unknown as typeof fetch, "ethereum");
    await expect(ethGetBalance(testAppConfig(), OWNER)).rejects.toThrow(
      /chainId 1/,
    );
  });

  it("reads an ERC-20 balance on the Ethereum client", async () => {
    const { encodeAbiParameters } = await import("viem");
    const word = (value: string | number | bigint, type: string) =>
      encodeAbiParameters([{ type }], [value as never]);
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        method?: string;
        params?: [{ data?: string }];
      };
      if (body.method === "eth_chainId") return jsonRpc("0x1");
      const data = body.params?.[0]?.data ?? "";
      if (data.startsWith("0x70a08231")) return jsonRpc(word(1000n, "uint256"));
      if (data.startsWith("0x06fdde03")) return jsonRpc(word("HEX", "string"));
      if (data.startsWith("0x95d89b41")) return jsonRpc(word("HEX", "string"));
      if (data.startsWith("0x313ce567")) return jsonRpc(word(8, "uint8"));
      return jsonRpc("0x");
    });
    resetRpcClient();
    setMultiRpcFetch(fetchMock as unknown as typeof fetch, "ethereum");
    const row = await ethGetTokenBalance(testAppConfig(), OWNER, "HEX");
    expect(row.token.toLowerCase()).toBe(HEX.toLowerCase());
    expect(row.symbol).toBe("HEX");
    expect(row.decimals).toBe(8);
    expect(row.balanceRaw).toBe("1000");
    expect(row.chain).toBe("ethereum");
    const comparison = row.same_address_comparison as {
      pulsechain_bridged_label: string;
    };
    expect(comparison.pulsechain_bridged_label).toBe("eHEX");
    expect(getMultiRpcState()).toBeNull();
  });
});

describe("Ethereum explorer", () => {
  it("requests the Ethereum explorer and redacts an API key", async () => {
    const seen: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        seen.push(String(input));
        return new Response("no", { status: 401 });
      }),
    );
    const cfg = testAppConfig({
      ethereumExplorerApi: "https://eth.blockscout.com/api",
      ethereumExplorerApiKey: "super-secret-key",
    });
    await expect(ethGetTransactionHistory(cfg, OWNER, 1, 5)).rejects.toBeInstanceOf(
      ExplorerError,
    );
    try {
      await ethGetTransactionHistory(cfg, OWNER, 1, 5);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      expect(message).not.toContain("super-secret-key");
      expect(stripSecrets(message)).not.toContain("super-secret-key");
      expect(message).toMatch(/ETHEREUM_EXPLORER_API/);
    }
    expect(seen[0]).toContain("https://eth.blockscout.com/api");
    expect(seen[0]).toContain("action=txlist");
    expect(seen[0]).toContain("apikey=");
  });

  it("returns token transfers from the configured explorer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return new Response(
          JSON.stringify({
            status: "1",
            message: "OK",
            result: [{ hash: "0xabc" }],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );
    const cfg = testAppConfig({
      ethereumExplorerApi: "https://eth.blockscout.com/api",
    });
    const row = await getAccountTokenTransfers(cfg, OWNER, {
      explorerApi: "https://eth.blockscout.com/api",
      explorerEnvVar: "ETHEREUM_EXPLORER_API",
    });
    expect(row).toEqual([{ hash: "0xabc" }]);
  });
});

describe("tool list and schemas", () => {
  function capture(agentWalletEnabled: boolean) {
    const schemas = new Map<string, z.ZodObject<z.ZodRawShape>>();
    const names: string[] = [];
    const server = {
      registerTool: (
        name: string,
        config: { inputSchema: z.ZodObject<z.ZodRawShape> },
      ) => {
        names.push(name);
        schemas.set(name, config.inputSchema);
      },
    };
    resetToolRegistry();
    registerAllTools(
      server as never,
      testAppConfig({ agentWalletEnabled }),
    );
    return { names, schemas };
  }

  it("keeps the same tool names with or without Ethereum env", () => {
    const plain = capture(false);
    const configured = capture(true);
    expect(plain.names.filter((name) => name.startsWith("eth_"))).toEqual([]);
    expect(new Set(plain.names)).toEqual(new Set(configured.names.filter((name) => {
      return !WALLET_WRITE_TOOL_NAMES.includes(
        name as (typeof WALLET_WRITE_TOOL_NAMES)[number],
      );
    })));
    for (const name of [
      "get_balance",
      "get_token_balance",
      "get_token_info",
      "read_contract",
      "get_block",
      "get_transaction_history",
      "get_token_transfers",
    ]) {
      expect(plain.names).toContain(name);
      expect(Object.keys(plain.schemas.get(name)?.shape ?? {})).toContain(
        "chain",
      );
      const parsed = plain.schemas.get(name)?.safeParse(
        name === "get_block"
          ? {}
          : name === "read_contract"
            ? {
                address: OWNER,
                abi: "function decimals() view returns (uint8)",
                functionName: "decimals",
              }
            : name === "get_token_info"
              ? { address: HEX }
              : name === "get_token_balance"
                ? { address: OWNER, token: HEX }
                : { address: OWNER },
      );
      expect(parsed?.success).toBe(true);
      if (parsed?.success) {
        expect(parsed.data.chain).toBe("pulsechain");
      }
    }
  });

  it("does not accept chain on wallet, prepare, or quote tools", () => {
    const { schemas } = capture(true);
    for (const name of [
      ...WALLET_WRITE_TOOL_NAMES,
      "prepare_transaction",
      "prepare_swap",
      "pulsex_quote",
      "estimate_gas",
      "get_portfolio",
      "get_transaction",
    ]) {
      const shape = schemas.get(name)?.shape ?? {};
      expect(Object.keys(shape), name).not.toContain("chain");
    }
  });
});
