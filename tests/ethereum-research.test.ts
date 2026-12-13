/**
 * Optional Ethereum mainnet research reads.
 * PulseChain defaults and the wallet surface stay on their existing path.
 */
import { encodeFunctionData, encodeFunctionResult, erc20Abi } from "viem";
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
  compareResearchAddress,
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
import { ethereumHealthSection } from "../src/tools/health.js";
import {
  ETH_LOG_MAX_SPAN,
  ethereumLogBounds,
  ethEstimateGas,
  ethGetBalance,
  ethGetLogs,
  ethGetPortfolio,
  ethGetTokenAllowance,
  ethGetTokenBalance,
  ethGetTokenInfo,
  ethGetTransactionHistory,
  ethMulticall,
  ethereumExplorerRead,
} from "../src/tools/chain/ethereumReads.js";
import { getTokenOverviewSoft } from "../src/data/explorer.js";
import {
  ethCheckAddressRisk,
  ethereumSupplyDistribution,
  ethHolderLeagues,
  ethTokenLiquidity,
  ethTokenPrice,
  ethTokenSafety,
} from "../src/tools/analytics/ethereumSurface.js";
import { computeSafetyScore } from "../src/tools/analytics/helpers.js";
import { getHexGlobalState, HEX_STAKE_ABI } from "../src/data/hexStake.js";
import { getEthereumHexStakeSummary } from "../src/data/hexStakeSummary.js";
import { getVerifiedEthereumClient } from "../src/data/rpc.js";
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

  it("compares an address with no RPC, including the pHEX exception", () => {
    const hex = compareResearchAddress(HEX) as {
      rpcUsed: boolean;
      phex_exception: boolean;
      pulsechain_bridged: { label: string; address: string };
      pulsechain_state_fork: { address: string };
      ep_guidance: string;
    };
    expect(hex.rpcUsed).toBe(false);
    expect(hex.phex_exception).toBe(true);
    expect(hex.pulsechain_state_fork.address.toLowerCase()).toBe(HEX.toLowerCase());
    expect(hex.pulsechain_bridged.label).toBe("eHEX");
    expect(hex.pulsechain_bridged.address).toBe(EHEX_ADDRESS);
    expect(hex.ep_guidance).toMatch(/pHEX/);
    expect(hex).toMatchObject({
      classification: "ethereum_original_and_pulsechain_state_fork",
    });
    const hexRow = hex as {
      counterparts: {
        ethereum_original: string;
        pulsechain_state_fork: string;
        pulsechain_bridged: string;
      };
    };
    expect(hexRow.counterparts.ethereum_original.toLowerCase()).toBe(HEX.toLowerCase());
    expect(hexRow.counterparts.pulsechain_state_fork.toLowerCase()).toBe(
      HEX.toLowerCase(),
    );
    expect(hexRow.counterparts.pulsechain_bridged).toBe(EHEX_ADDRESS);

    const bridged = compareResearchAddress(EHEX_ADDRESS) as {
      phex_exception: boolean;
      ethereum_original: { address: string };
      phex_note: string;
    };
    expect(bridged.phex_exception).toBe(true);
    expect(bridged).toMatchObject({ classification: "pulsechain_bridged" });
    expect(bridged.ethereum_original.address.toLowerCase()).toBe(HEX.toLowerCase());
    expect(bridged.phex_note).toMatch(/preferred HEX/);

    const unknown = compareResearchAddress(OWNER) as {
      rpcUsed: boolean;
      phex_exception: boolean;
      ep_guidance: string;
    };
    expect(unknown.rpcUsed).toBe(false);
    expect(unknown.phex_exception).toBe(false);
    expect(unknown.ep_guidance).toMatch(/e\* = bridged/);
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

  it("reads an Ethereum portfolio and allowance without touching PulseChain", async () => {
    const { encodeAbiParameters } = await import("viem");
    const word = (value: string | number | bigint, type: string) =>
      encodeAbiParameters([{ type }], [value as never]);
    const urls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      urls.push(String(input));
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        method?: string;
        params?: [{ data?: string }];
      };
      if (body.method === "eth_chainId") return jsonRpc("0x1");
      if (body.method === "eth_getBalance") return jsonRpc("0xde0b6b3a7640000");
      const data = body.params?.[0]?.data ?? "";
      if (data.startsWith("0x70a08231")) return jsonRpc(word(1000n, "uint256"));
      if (data.startsWith("0xdd62ed3e")) return jsonRpc(word(7n, "uint256"));
      if (data.startsWith("0x06fdde03")) return jsonRpc(word("HEX", "string"));
      if (data.startsWith("0x95d89b41")) return jsonRpc(word("HEX", "string"));
      if (data.startsWith("0x313ce567")) return jsonRpc(word(8, "uint8"));
      return jsonRpc("0x");
    });
    resetRpcClient();
    setMultiRpcFetch(fetchMock as unknown as typeof fetch, "ethereum");
    const cfg = testAppConfig();
    const portfolio = await ethGetPortfolio(cfg, OWNER, ["HEX"], false);
    expect(portfolio.chainId).toBe(1);
    expect(portfolio.signing).toBe(false);
    expect(portfolio.native).toBeNull();
    expect(portfolio.tokenCount).toBe(1);
    expect(portfolio.tokens[0]?.symbol).toBe("HEX");
    expect(portfolio.tokens[0]?.balanceRaw).toBe("1000");
    const allowance = await ethGetTokenAllowance(cfg, "HEX", OWNER, OWNER);
    expect(allowance.allowanceRaw).toBe("7");
    expect(allowance.signing).toBe(false);
    expect(allowance.chain).toBe("ethereum");
    expect(urls.some((url) => url.includes("rpc.pulsechain.com"))).toBe(false);

    const hexState = await getHexGlobalState(
      cfg,
      "phex",
      await getVerifiedEthereumClient(cfg),
    );
    expect(hexState.ok).toBe(false);
    if (!hexState.ok) {
      expect(hexState.contract?.label).toBe("HEX");
      expect(hexState).toMatchObject({ chain: "ethereum", signing: false });
    }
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

  it("sends blockscout overview reads to the Ethereum explorer", async () => {
    const seen: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        seen.push(String(input));
        return new Response(
          JSON.stringify({ status: "0", message: "NOTOK", result: null }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );
    const cfg = testAppConfig();
    const result = await getTokenOverviewSoft(cfg, HEX, {
      holderLimit: 1,
      ...ethereumExplorerRead(cfg),
    });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((url) => url.includes("eth.blockscout.com"))).toBe(true);
    expect(seen.some((url) => url.includes("scan.pulsechain.com"))).toBe(false);
    expect(JSON.stringify(result)).not.toMatch(/scan\.pulsechain\.com/);
  });

  it("scores an address from the Ethereum explorer without PulseChain labels", async () => {
    const seen: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        seen.push(String(input));
        const url = String(input);
        if (url.includes("getcontractcreation")) {
          return new Response(
            JSON.stringify({ status: "1", message: "OK", result: [] }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            status: "1",
            message: "OK",
            result: [
              {
                from: "0x0000000000000000000000000000000000000002",
                to: HEX,
                value: "1",
                timeStamp: "1700000000",
                hash: `0x${"11".repeat(32)}`,
                isError: "0",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );
    const row = await ethCheckAddressRisk(testAppConfig(), HEX, 5);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((url) => url.includes("eth.blockscout.com"))).toBe(true);
    expect(seen.some((url) => url.includes("scan.pulsechain.com"))).toBe(false);
    expect(row.chain).toBe("ethereum");
    expect(row.signing).toBe(false);
    expect(row.knownLabel).toMatchObject({
      name: "HEX",
      category: "ethereum_original",
    });
    expect(JSON.stringify(row.knownLabel)).not.toMatch(/core_token/);
    expect(row.same_address_comparison).toMatchObject({
      classification: "ethereum_original_and_pulsechain_state_fork",
      pulsechain_state_fork_label: "pHEX",
    });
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
    expect(plain.names).not.toContain("get_logs");
    expect(plain.names).not.toContain("compare_address");
    expect(plain.names).not.toContain("token_identity_cross_chain");
    for (const name of [
      "get_balance",
      "get_token_balance",
      "get_token_allowance",
      "get_portfolio",
      "get_token_info",
      "read_contract",
      "get_block",
      "get_transaction_history",
      "get_token_transfers",
      "get_transaction",
      "get_gas_price",
      "estimate_gas",
      "blockscout_event_logs",
      "blockscout_token_overview",
      "blockscout_contract_abi",
      "blockscout_address_activity",
      "hex_global_state",
      "hex_stakes_for_address",
      "get_wallet_balances",
      "check_address_risk",
      "get_deployer_reputation",
      "get_funding_tree",
      "get_holder_rank",
      "get_token_safety",
      "get_holder_leagues",
      "get_token_price",
      "get_token_liquidity",
      "get_token_history",
      "get_market_overview",
      "get_top_tokens",
      "get_top_pairs",
      "get_honeypots",
      "get_scam_alerts",
      "defillama_pulsechain_tvl",
      "defillama_pulsechain_protocols",
      "hex_stake_summary",
      "get_bridge_stats",
    ]) {
      expect(plain.names).toContain(name);
      expect(Object.keys(plain.schemas.get(name)?.shape ?? {})).toContain(
        "chain",
      );
      const txHash = `0x${"ab".repeat(32)}`;
      const parsed = plain.schemas.get(name)?.safeParse(
          name === "get_block" ||
          name === "get_gas_price" ||
          name === "estimate_gas" ||
          name === "blockscout_event_logs" ||
          name === "hex_global_state" ||
          name === "get_market_overview" ||
          name === "get_scam_alerts"
          ? {}
          : name === "get_token_history"
            ? { address: HEX }
          : name === "get_transaction"
            ? { hash: txHash }
          : name === "read_contract"
            ? {
                address: OWNER,
                abi: "function decimals() view returns (uint8)",
                functionName: "decimals",
              }
            : name === "get_token_info" || name === "blockscout_contract_abi"
              ? { address: HEX }
              : name === "blockscout_token_overview"
                ? { contractAddress: HEX }
              : name === "get_token_balance"
                ? { address: OWNER, token: HEX }
                : name === "get_token_allowance"
                  ? { token: HEX, owner: OWNER, spender: OWNER }
                  : name === "hex_stakes_for_address"
                    ? { staker: OWNER }
                : name === "get_deployer_reputation"
                  ? { contractAddress: HEX }
                  : name === "get_holder_rank"
                    ? { token: HEX, address: OWNER }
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
    ]) {
      const shape = schemas.get(name)?.shape ?? {};
      expect(Object.keys(shape), name).not.toContain("chain");
    }
    expect(Object.keys(schemas.get("get_token_info")?.shape ?? {})).toContain(
      "crossChain",
    );
    const info = schemas.get("get_token_info")?.safeParse({ address: HEX });
    expect(info?.success).toBe(true);
    if (info?.success) expect(info.data.crossChain).toBe(false);
  });
});

describe("Ethereum log bounds and failure text", () => {
  it("caps eth_getLogs and rejects a wide range before RPC", () => {
    const latest = 20_000n;
    const tight = ethereumLogBounds(latest, Number(latest - 10n), Number(latest));
    expect(tight.toBlock - tight.fromBlock).toBe(10n);
    expect(() => ethereumLogBounds(latest, 0, Number(latest))).toThrow(
      new RegExp(ETH_LOG_MAX_SPAN.toString()),
    );
    const omitted = ethereumLogBounds(latest);
    expect(omitted.toBlock).toBe(latest);
    expect(omitted.toBlock - omitted.fromBlock).toBe(99n);
  });

  it("says the public defaults are not configured when they fail", async () => {
    resetRpcClient();
    setMultiRpcFetch(async () => {
      throw new Error("fetch failed");
    }, "ethereum");
    await expect(ethGetBalance(testAppConfig(), OWNER)).rejects.toThrow(
      /not configured/,
    );
    await expect(ethGetBalance(testAppConfig(), OWNER)).rejects.toThrow(
      /transient/,
    );
  });

  it("calls a configured Ethereum RPC failure transient", async () => {
    resetRpcClient();
    setMultiRpcFetch(async () => {
      throw new Error("fetch failed");
    }, "ethereum");
    await expect(
      ethGetBalance(
        testAppConfig({
          ethereumConfigured: true,
          ethereumRpcUrlSingle: "https://eth.example",
        }),
        OWNER,
      ),
    ).rejects.toThrow(/transient failure/);
    await expect(
      ethGetBalance(
        testAppConfig({
          ethereumConfigured: true,
          ethereumRpcUrlSingle: "https://eth.example",
        }),
        OWNER,
      ),
    ).rejects.toThrow(/configured ETHEREUM_RPC_URLS/);
  });

  it("reads logs and estimates gas on the Ethereum client", async () => {
    resetRpcClient();
    setMultiRpcFetch(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as { method?: string };
      if (body.method === "eth_chainId") return jsonRpc("0x1");
      if (body.method === "eth_blockNumber") return jsonRpc("0x1000");
      if (body.method === "eth_getLogs") return jsonRpc([]);
      if (body.method === "eth_estimateGas") return jsonRpc("0x5208");
      return jsonRpc("0x0");
    }, "ethereum");
    const cfg = testAppConfig();
    const logs = await ethGetLogs(cfg, { fromBlock: "0x0ff0", toBlock: "0x1000" });
    expect(logs.source).toBe("eth_getLogs");
    expect(logs.count).toBe(0);
    expect(logs.signing).toBe(false);
    const gas = await ethEstimateGas(cfg, { to: OWNER });
    expect(gas.gasEstimate).toBe("21000");
    expect(gas.signing).toBe(false);
  });

  it("refuses an oversized Ethereum multicall before RPC", async () => {
    const call = {
      address: OWNER,
      abi: "function decimals() view returns (uint8)",
      functionName: "decimals",
    };
    await expect(
      ethMulticall(testAppConfig(), Array.from({ length: 21 }, () => call)),
    ).rejects.toThrow(/at most 20/);
  });
});

describe("Ethereum holder leagues and token safety stay research-only", () => {
  it("omits liquidity when the safety score has no pool read", () => {
    const scored = computeSafetyScore({
      verified: true,
      ownershipRenounced: true,
      liquidityUsd: null,
      topHolderShare: null,
      top10Share: null,
      ageDays: null,
      honeypotFlags: [],
      suspiciousAbi: [],
    });
    expect(scored.factors.liquidity).toBeUndefined();
    const withLiquidity = computeSafetyScore({
      verified: true,
      ownershipRenounced: true,
      liquidityUsd: 0,
      topHolderShare: null,
      top10Share: null,
      ageDays: null,
      honeypotFlags: [],
      suspiciousAbi: [],
    });
    expect(withLiquidity.factors.liquidity?.detail).toMatch(/\$0/);
  });

  it("rejects PulseChain-only league symbols and prices Ethereum holders from public data", async () => {
    await expect(ethHolderLeagues(loadConfig({}), { symbol: "PLS" })).rejects.toThrow(
      /PulseChain/,
    );
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("dexscreener.com")) {
        return new Response(
          JSON.stringify([
            {
              chainId: "ethereum",
              dexId: "uniswap",
              url: "https://dexscreener.com/ethereum/pair",
              pairAddress: OWNER,
              baseToken: { address: HEX, name: "HEX", symbol: "HEX" },
              quoteToken: { address: OWNER, name: "USD", symbol: "USD" },
              priceUsd: "0.004",
              liquidity: { usd: 250000 },
            },
          ]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("/holders")) {
        return new Response(
          JSON.stringify({
            items: [
              {
                address: {
                  hash: OWNER,
                  is_contract: true,
                  name: "Hex Stake",
                  is_verified: true,
                },
                value: "1",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({ symbol: "HEX", decimals: "8", holders: "3", name: "HEX" }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    const row = await ethHolderLeagues(loadConfig({}), { symbol: "HEX" });
    expect(row.chainId).toBe(1);
    expect(row.price_usd).toBe(0.004);
    expect(row.tiers.length).toBeGreaterThan(0);
    expect(row.signing).toBe(false);
    expect(row.top_holders[0]?.tier).toBe("turtle");
    expect(row.top_holders[0]?.is_contract).toBe(true);
    expect(row.top_holders[0]?.name).toBe("Hex Stake");
    expect(row.top_holders[0]?.is_verified).toBe(true);
    expect(JSON.stringify(row.same_address_comparison)).toMatch(/eHEX|bridged/);
    expect(row.supply_distribution.total_supply).toBeNull();
    expect(row.supply_distribution.holders[0]?.share).toBeNull();
    expect(row.supply_distribution.sample_share).toBeNull();
    expect(row.supply_distribution.note).toMatch(/not the full holder set/);
  });

  it("scales holder shares from raw balances and leaves a bad balance null", () => {
    const row = ethereumSupplyDistribution(
      [
        { address: "0x0000000000000000000000000000000000000002", balance_raw: "25" },
        { address: "0x0000000000000000000000000000000000000001", balance_raw: "75" },
        { address: "0x0000000000000000000000000000000000000003", balance_raw: "nope" },
      ],
      "100",
    );
    expect(row.holders.map((holder) => holder.share)).toEqual([
      "0.750000",
      "0.250000",
      null,
    ]);
    expect(row.sample_share).toBeNull();
    expect(row.top1_share).toBe("0.750000");
    expect(row.top10_share).toBeNull();
    expect(row.note).toMatch(/sample only|not the full holder set/);
    const clean = ethereumSupplyDistribution(
      [
        { address: "0x0000000000000000000000000000000000000001", balance_raw: "60" },
        { address: "0x0000000000000000000000000000000000000002", balance_raw: "40" },
      ],
      "100",
    );
    expect(clean.top1_share).toBe("0.600000");
    expect(clean.top10_share).toBe("1.000000");
    expect(clean.sample_share).toBe("1.000000");
    const missing = ethereumSupplyDistribution(
      [{ address: "0x0000000000000000000000000000000000000001", balance_raw: "10" }],
      null,
    );
    expect(missing.holders[0]?.share).toBeNull();
    expect(missing.sample_share).toBeNull();
    expect(missing.top1_share).toBeNull();
    expect(missing.top10_share).toBeNull();
  });

  it("prices and lists Ethereum liquidity from public pairs without inventing a quote-side price", async () => {
    const pair = (base: string, price: string) => ({
      chainId: "ethereum",
      dexId: "uniswap",
      url: "https://dexscreener.com/ethereum/pair",
      pairAddress: OWNER,
      baseToken: { address: base, name: "Token", symbol: base === HEX ? "HEX" : "OTHER" },
      quoteToken: { address: OWNER, name: "USD", symbol: "USD" },
      priceUsd: price,
      priceChange: { h24: 1.5, h1: 0.2, m5: -0.05 },
      volume: { h24: 1000 },
      liquidity: { usd: 250000 },
    });
    vi.stubGlobal("fetch", async () => {
      return new Response(JSON.stringify([pair(HEX, "0.004"), pair(OWNER, "99")]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    const price = await ethTokenPrice(loadConfig({}), HEX);
    expect(price.chainId).toBe(1);
    expect(price.price_usd).toBe(0.004);
    expect(price.price_pls).toBeNull();
    expect(price.price_change_m5).toBe(-0.05);
    expect(price.price_change_h1).toBe(0.2);
    expect(price.txns_h24).toBeNull();
    expect(price.volume_usd_m5).toBeNull();
    expect(price.boosts_active).toBeNull();
    expect(price.txns_m5).toBeNull();
    expect(price.labels).toBeNull();
    expect(price.liquidity_base).toBeNull();
    expect(price.liquidity_quote).toBeNull();
    expect(price.fdv).toBeNull();
    expect(price.price_native).toBeNull();
    expect(price.quote_token).toEqual({ address: OWNER, symbol: "USD" });
    expect(price.signing).toBe(false);
    const liquidity = await ethTokenLiquidity(loadConfig({}), HEX, 10);
    expect(liquidity.pair_count).toBe(2);
    expect(liquidity.total_liquidity_usd).toBe(500000);
    expect(liquidity.pairs[0]?.price_usd).toBe(0.004);
    expect(liquidity.pairs[0]?.price_change_h24).toBe(1.5);
    expect(liquidity.pairs[0]?.price_change_m5).toBe(-0.05);
    expect(liquidity.pairs[0]?.price_change_h1).toBe(0.2);
    expect(liquidity.pairs[0]?.price_change_h6).toBeNull();
    expect(liquidity.pairs[0]?.volume_usd_m5).toBeNull();
    expect(liquidity.pairs[0]?.labels).toBeNull();
    expect(liquidity.pairs[0]?.liquidity_base).toBeNull();
    expect(liquidity.pairs[1]?.price_usd).toBeNull();
    expect(liquidity.signing).toBe(false);
    vi.stubGlobal("fetch", async () => {
      return new Response(JSON.stringify([pair(OWNER, "99")]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    const missing = await ethTokenPrice(loadConfig({}), HEX);
    expect(missing.price_usd).toBeNull();
    expect(missing.price_change_m5).toBeNull();
    expect(missing.fdv).toBeNull();
    expect(missing.quote_token).toBeNull();
    expect(missing.note).toMatch(/not invented|No public DexScreener/i);
  });

  it("keeps published m5 volume, labels, and reserves on the Ethereum price and liquidity rows", async () => {
    vi.stubGlobal("fetch", async () => {
      return new Response(
        JSON.stringify([
          {
            chainId: "ethereum",
            dexId: "uniswap",
            url: "https://dexscreener.com/ethereum/pair",
            pairAddress: OWNER,
            labels: ["v3", ""],
            baseToken: { address: HEX, name: "HEX", symbol: "HEX" },
            quoteToken: { address: OWNER, name: "USD", symbol: "USD" },
            priceUsd: "0.004",
            priceNative: "0.000002",
            priceChange: { m5: -0.05, h24: 1.5 },
            volume: { h24: 1000, m5: 12 },
            liquidity: { usd: 250000, base: 4, quote: 9 },
            boosts: { active: 0 },
            txns: { m5: { buys: 2, sells: 1 }, h24: { buys: 3, sells: 4 } },
          },
        ]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    const price = await ethTokenPrice(loadConfig({}), HEX);
    expect(price.volume_usd_m5).toBe(12);
    expect(price.txns_m5).toEqual({ buys: 2, sells: 1 });
    expect(price.labels).toEqual(["v3"]);
    expect(price.liquidity_base).toBe(4);
    expect(price.liquidity_quote).toBe(9);
    expect(price.boosts_active).toBe(0);
    expect(price.signing).toBe(false);
    const liquidity = await ethTokenLiquidity(loadConfig({}), HEX, 5);
    expect(liquidity.pairs[0]?.volume_usd_m5).toBe(12);
    expect(liquidity.pairs[0]?.txns_m5).toEqual({ buys: 2, sells: 1 });
    expect(liquidity.pairs[0]?.labels).toEqual(["v3"]);
    expect(liquidity.pairs[0]?.liquidity_base).toBe(4);
    expect(liquidity.pairs[0]?.liquidity_quote).toBe(9);
    expect(liquidity.pairs[0]?.boosts_active).toBe(0);
    expect(liquidity.pairs[0]?.price_change_m5).toBe(-0.05);
  });

  it("reads Ethereum totalSupply from RPC and soft-verifies without clearing metadata", async () => {
    const selector = (name: "name" | "symbol" | "decimals" | "totalSupply") =>
      encodeFunctionData({ abi: erc20Abi, functionName: name }).slice(0, 10).toLowerCase();
    const encoded = (name: "name" | "symbol" | "decimals" | "totalSupply", result: unknown) =>
      encodeFunctionResult({
        abi: erc20Abi,
        functionName: name,
        result: result as never,
      });
    setMultiRpcFetch(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        id?: unknown;
        method?: string;
        params?: unknown[];
      };
      if (body.method === "eth_chainId") {
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: "0x1" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      const tx = body.params?.[0] as { data?: string } | undefined;
      const sel = String(tx?.data ?? "").slice(0, 10).toLowerCase();
      const result =
        sel === selector("name")
          ? encoded("name", "Hex")
          : sel === selector("symbol")
            ? encoded("symbol", "HEX")
            : sel === selector("decimals")
              ? encoded("decimals", 8)
              : sel === selector("totalSupply")
                ? encoded("totalSupply", 1000n)
                : null;
      if (!result) {
        return new Response(
          JSON.stringify({ jsonrpc: "2.0", id: body.id, error: { message: `unexpected ${sel}` } }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }, "ethereum");
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("getsourcecode") || url.includes("action=getsourcecode")) {
        return new Response(
          JSON.stringify({
            status: "1",
            message: "OK",
            result: [
              {
                SourceCode: "contract Hex {}",
                ABI: "[]",
                ContractName: "HEX",
                CompilerVersion: "v0.8.19+commit.7dd6d404",
                Proxy: "0",
                Implementation: "",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ status: "0", message: "no", result: null }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    const info = await ethGetTokenInfo(loadConfig({}), HEX);
    expect(info.chainId).toBe(1);
    expect(info.name).toBe("Hex");
    expect(info.symbol).toBe("HEX");
    expect(info.total_supply_raw).toBe("1000");
    expect(info.total_supply_source).toBe("rpc");
    expect(info.total_supply_formatted).toBe("0.00001");
    expect(info.pulsechain_subgraph).toBe(false);
    expect(info.verified).toBe(true);
    expect(info.contract_name).toBe("HEX");
    expect(info.compiler_version).toBe("v0.8.19+commit.7dd6d404");
    expect(info.proxy).toBe("0");
    expect(info.implementation).toBeNull();
    expect(info.contract_creator).toBeNull();
    expect(info.creation_tx_hash).toBeNull();
    expect(info.note).toMatch(/soft explorer source-code hint/);
    expect(info.note).toMatch(/creation record/);
    expect(JSON.stringify(info)).not.toMatch(/contract Hex \{\}/);
  });

  it("keeps token metadata when soft verification fails", async () => {
    const selector = (name: "name" | "symbol" | "decimals" | "totalSupply") =>
      encodeFunctionData({ abi: erc20Abi, functionName: name }).slice(0, 10).toLowerCase();
    const encoded = (name: "name" | "symbol" | "decimals" | "totalSupply", result: unknown) =>
      encodeFunctionResult({
        abi: erc20Abi,
        functionName: name,
        result: result as never,
      });
    setMultiRpcFetch(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        id?: unknown;
        method?: string;
        params?: unknown[];
      };
      if (body.method === "eth_chainId") {
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: "0x1" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      const tx = body.params?.[0] as { data?: string } | undefined;
      const sel = String(tx?.data ?? "").slice(0, 10).toLowerCase();
      const result =
        sel === selector("name")
          ? encoded("name", "Hex")
          : sel === selector("symbol")
            ? encoded("symbol", "HEX")
            : sel === selector("decimals")
              ? encoded("decimals", 8)
              : sel === selector("totalSupply")
                ? encoded("totalSupply", 1000n)
                : null;
      if (!result) {
        return new Response(
          JSON.stringify({ jsonrpc: "2.0", id: body.id, error: { message: `unexpected ${sel}` } }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }, "ethereum");
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("getsourcecode") || url.includes("action=getsourcecode")) {
        return new Response("nope", { status: 503 });
      }
      return new Response(JSON.stringify({ status: "0", message: "no", result: null }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    const info = await ethGetTokenInfo(loadConfig({}), HEX);
    expect(info.name).toBe("Hex");
    expect(info.symbol).toBe("HEX");
    expect(info.total_supply_raw).toBe("1000");
    expect(info.verified).toBe(false);
    expect(info.contract_name).toBeNull();
    expect(info.compiler_version).toBeNull();
    expect(info.proxy).toBeNull();
    expect(info.implementation).toBeNull();
    expect(info.contract_creator).toBeNull();
    expect(info.creation_tx_hash).toBeNull();
  });

  it("keeps token metadata when the creation record is present and when it is not", async () => {
    const selector = (name: "name" | "symbol" | "decimals" | "totalSupply") =>
      encodeFunctionData({ abi: erc20Abi, functionName: name }).slice(0, 10).toLowerCase();
    const encoded = (name: "name" | "symbol" | "decimals" | "totalSupply", result: unknown) =>
      encodeFunctionResult({
        abi: erc20Abi,
        functionName: name,
        result: result as never,
      });
    setMultiRpcFetch(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        id?: unknown;
        method?: string;
        params?: unknown[];
      };
      if (body.method === "eth_chainId") {
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: "0x1" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      const tx = body.params?.[0] as { data?: string } | undefined;
      const sel = String(tx?.data ?? "").slice(0, 10).toLowerCase();
      const result =
        sel === selector("name")
          ? encoded("name", "Hex")
          : sel === selector("symbol")
            ? encoded("symbol", "HEX")
            : sel === selector("decimals")
              ? encoded("decimals", 8)
              : sel === selector("totalSupply")
                ? encoded("totalSupply", 1000n)
                : null;
      if (!result) {
        return new Response(
          JSON.stringify({ jsonrpc: "2.0", id: body.id, error: { message: `unexpected ${sel}` } }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }, "ethereum");
    const creator = "0x1111111111111111111111111111111111111111";
    const txHash = `0x${"ab".repeat(32)}`;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("getcontractcreation")) {
        return new Response(
          JSON.stringify({
            status: "1",
            message: "OK",
            result: [{ contractCreator: creator, txHash }],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ status: "0", message: "no", result: null }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    const info = await ethGetTokenInfo(loadConfig({}), HEX);
    expect(info.name).toBe("Hex");
    expect(info.symbol).toBe("HEX");
    expect(info.total_supply_raw).toBe("1000");
    expect(info.contract_creator).toBe(creator);
    expect(info.creation_tx_hash).toBe(txHash);
    expect(info.verified).toBe(false);
    expect(info).not.toHaveProperty("bytecode");
    expect(info).not.toHaveProperty("SourceCode");
  });

  it("scores an Ethereum token without treating missing PulseX liquidity as zero", async () => {
    setMultiRpcFetch(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as { method?: string };
      if (body.method === "eth_chainId") return jsonRpc("0x1");
      return jsonRpc(`0x${"0".repeat(63)}1`);
    }, "ethereum");
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/holders")) {
        return new Response(
          JSON.stringify({
            items: [
              {
                address: { hash: OWNER, is_contract: false },
                value: "10",
                token: { total_supply: "100" },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("getsourcecode") || url.includes("module=contract")) {
        return new Response(
          JSON.stringify({
            status: "1",
            message: "OK",
            result: [{ SourceCode: "contract Hex {}", ABI: "[]", ContractName: "HEX" }],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ status: "0", message: "not found", result: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    const row = await ethTokenSafety(loadConfig({}), HEX);
    expect(row.chainId).toBe(1);
    expect(row.liquidity_usd).toBeNull();
    expect(row.age_days).toBeNull();
    expect(row.factors.liquidity).toBeUndefined();
    expect(row.signing).toBe(false);
    expect(row.limitations.join(" ")).toMatch(/omitted/);
  });

  it("uses published DexScreener liquidity and pair age and does not zero a missing figure", async () => {
    setMultiRpcFetch(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as { method?: string };
      if (body.method === "eth_chainId") return jsonRpc("0x1");
      return jsonRpc(`0x${"0".repeat(63)}1`);
    }, "ethereum");
    const created = Math.floor(Date.now() / 1000) - 10 * 86_400;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/tokens/v1/")) {
        return new Response(
          JSON.stringify([
            {
              chainId: "ethereum",
              dexId: "uniswap",
              pairAddress: OWNER,
              baseToken: { address: HEX, symbol: "HEX", name: "HEX" },
              quoteToken: { address: OWNER, symbol: "WETH", name: "WETH" },
              priceUsd: "0.01",
              liquidity: { usd: 25_000 },
              pairCreatedAt: created,
            },
            {
              chainId: "ethereum",
              dexId: "uniswap",
              pairAddress: "0x1111111111111111111111111111111111111111",
              baseToken: { address: HEX, symbol: "HEX", name: "HEX" },
              quoteToken: { address: OWNER, symbol: "USDC", name: "USDC" },
              priceUsd: "0.01",
              liquidity: { usd: 5_000 },
            },
          ]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("/holders")) {
        return new Response(
          JSON.stringify({
            items: [
              {
                address: { hash: OWNER, is_contract: false },
                value: "10",
                token: { total_supply: "100" },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ status: "0", result: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    const row = await ethTokenSafety(loadConfig({}), HEX);
    expect(row.liquidity_usd).toBe(30_000);
    expect(row.pair_count).toBe(2);
    expect(row.age_days).toBeGreaterThan(9);
    expect(row.age_days).toBeLessThan(11);
    expect(row.factors.liquidity).toBeDefined();
    expect(row.factors.age).toBeDefined();
    expect(row.signing).toBe(false);
    expect(row.price_pls).toBeUndefined();
  });
});

describe("ethereum hex stake summary", () => {
  it("rejects a bad window before RPC", async () => {
    const result = await getEthereumHexStakeSummary(testAppConfig(), OWNER, {
      endingWithinDays: -1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.chain).toBe("ethereum");
      expect(result.signing).toBe(false);
      expect(result.reason).toMatch(/endingWithinDays/);
    }
  });

  it("summarizes original HEX stakes without inventing a USD price", async () => {
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    const selector = (name: string, args?: readonly unknown[]) =>
      encodeFunctionData({
        abi: HEX_STAKE_ABI,
        functionName: name as never,
        args: args as never,
      })
        .slice(0, 10)
        .toLowerCase();
    const encoded = (name: string, result: unknown) =>
      encodeFunctionResult({
        abi: HEX_STAKE_ABI,
        functionName: name as never,
        result: result as never,
      });
    const currentDay = selector("currentDay");
    const globals = selector("globals");
    const stakeCount = selector("stakeCount", [OWNER as `0x${string}`]);
    const stakeLists = selector("stakeLists", [OWNER as `0x${string}`, 0n]);
    setMultiRpcFetch(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as
        | { id?: unknown; method?: string; params?: unknown[] }
        | Array<{ id?: unknown; method?: string; params?: unknown[] }>;
      const calls = Array.isArray(body) ? body : [body];
      const results = calls.map((call) => {
        if (call.method === "eth_chainId") {
          return { jsonrpc: "2.0", id: call.id, result: "0x1" };
        }
        if (call.method === "eth_call") {
          const tx = call.params?.[0] as { data?: string } | undefined;
          const sel = String(tx?.data ?? "").slice(0, 10).toLowerCase();
          if (sel === currentDay) {
            return { jsonrpc: "2.0", id: call.id, result: encoded("currentDay", 1000n) };
          }
          if (sel === globals) {
            return {
              jsonrpc: "2.0",
              id: call.id,
              result: encoded("globals", [1n, 2n, 100000n, 0n, 1n, 3n, 4n, 0n]),
            };
          }
          if (sel === stakeCount) {
            return { jsonrpc: "2.0", id: call.id, result: encoded("stakeCount", 1n) };
          }
          if (sel === stakeLists) {
            return {
              jsonrpc: "2.0",
              id: call.id,
              result: encoded("stakeLists", [1n, 100_000_000n, 100_000n, 900, 200, 0, false]),
            };
          }
          return {
            jsonrpc: "2.0",
            id: call.id,
            error: { message: `unexpected ${sel}` },
          };
        }
        return { jsonrpc: "2.0", id: call.id, error: { message: call.method ?? "unknown" } };
      });
      return new Response(JSON.stringify(Array.isArray(body) ? results : results[0]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }, "ethereum");

    const result = await getEthereumHexStakeSummary(testAppConfig(), OWNER, {
      endingWithinDays: 30,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.chain).toBe("ethereum");
    expect(result.chainId).toBe(1);
    expect(result.researchOnly).toBe(true);
    expect(result.signing).toBe(false);
    expect(result.data.contract).toBe("HEX");
    expect(result.data.contractAddress).toBe(HEX_ADDRESS);
    expect(result.data.stakes).toHaveLength(1);
    expect(result.data.stakes[0]?.daysLeft).toBe(100);
    expect(result.data.priceContext.symbol).toBe("HEX");
    expect(result.data.priceContext.priceUsd).toBeNull();
    expect(result.data.priceContext.note).toMatch(/not a pHEX\/eHEX premium/);
    expect(result.data.versionNote).toMatch(/pHEX/);
    expect(result.data.disclaimer).toMatch(/not bridged eHEX/);
  });
});

describe("health omits Ethereum until ETHEREUM_* is set", () => {
  it("keeps the PulseChain health payload free of an ethereum key", () => {
    const health = ethereumHealthSection(testAppConfig());
    expect(health).toBeUndefined();
  });

  it("adds an Ethereum section without the explorer key", () => {
    const section = ethereumHealthSection(
      testAppConfig({
        ethereumConfigured: true,
        ethereumRpcUrlSingle: "https://eth.example",
        ethereumExplorerApi: "https://eth.blockscout.com/api",
        ethereumExplorerApiKey: "super-secret",
      }),
    );
    expect(section?.chainId).toBe(1);
    expect(section?.signing).toBe(false);
    expect(section?.usingPublicRpcDefaults).toBe(false);
    expect(section?.primaryRpcUrl).toBe("https://eth.example");
    expect(JSON.stringify(section)).not.toContain("super-secret");
  });
});
