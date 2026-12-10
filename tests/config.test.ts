import { describe, expect, it } from "vitest";
import {
  loadConfig,
  parseRpcUrlList,
  formatEnvValidationError,
  assertMasterKeyConfigured,
} from "../src/config.js";
import {
  DEFAULT_EXPLORER_API,
  DEFAULT_EXPLORER_UI,
  DEFAULT_HTTP_TIMEOUT_MS,
  DEFAULT_TESTNET_EXPLORER_UI,
  explorerUiBaseFromApi,
  explorerUiHost,
  DEFAULT_PULSEX_SUBGRAPH_V1,
  DEFAULT_PULSEX_SUBGRAPH_V2,
  DEFAULT_RPC_URL,
  DEFAULT_RPC_URLS,
  DEFAULT_TESTNET_EXPLORER_API,
  DEFAULT_TESTNET_PULSEX_SUBGRAPH_V1,
  DEFAULT_TESTNET_PULSEX_SUBGRAPH_V2,
  DEFAULT_TESTNET_RPC_URLS,
} from "../src/constants.js";
import { ConfigError } from "../src/utils/errors.js";
import { z } from "zod";

/** Valid 64-char hex master key for tests that need wallets on. */
const TEST_MASTER_KEY = "a".repeat(64);

describe("loadConfig", () => {
  it("defaults research-only without master key", () => {
    const cfg = loadConfig({});
    expect(cfg.agentWalletEnabled).toBe(false);
    expect(cfg.agentWalletMasterKey).toBeUndefined();
    expect(cfg.agentWalletMultiprocStrict).toBe(false);
  });

  it("missing-key ConfigError steers to write-only path; never console.log randomBytes recipe", () => {
    let msg = "";
    try {
      loadConfig({ AGENT_WALLET_ENABLED: "true" });
    } catch (e) {
      msg = e instanceof Error ? e.message : String(e);
    }
    expect(msg.length).toBeGreaterThan(20);
    expect(msg).toMatch(/generate-wallet-env|install-for-host/i);
    expect(msg).toMatch(/write-only|never prints|\.env\.wallet|launcher/i);
    // Must not re-teach print-then-paste key generation (review R1)
    expect(msg).not.toMatch(/console\.log/);
    expect(msg).not.toMatch(/randomBytes/);
    expect(msg).not.toMatch(/require\(['"]crypto['"]\)/);
  });

  it("short passphrase ConfigError steers to write-only path; never console.log recipe", () => {
    let msg = "";
    try {
      assertMasterKeyConfigured("short");
    } catch (e) {
      msg = e instanceof Error ? e.message : String(e);
    }
    expect(msg).toMatch(/too short|passphrase/i);
    expect(msg).toMatch(/generate-wallet-env|install-for-host/i);
    expect(msg).not.toMatch(/console\.log/);
    expect(msg).not.toMatch(/randomBytes/);
  });

  it("master key alone does not enable wallets; ENABLED=true is required", () => {
    const off = loadConfig({
      AGENT_WALLET_MASTER_KEY: TEST_MASTER_KEY,
    });
    expect(off.agentWalletEnabled).toBe(false);
    expect(off.agentWalletMultiprocStrict).toBe(false);

    const cfg = loadConfig({
      AGENT_WALLET_ENABLED: "true",
      AGENT_WALLET_MASTER_KEY: TEST_MASTER_KEY,
    });
    expect(cfg.agentWalletEnabled).toBe(true);
    expect(cfg.agentWalletMasterKey).toBe(TEST_MASTER_KEY);
    expect(cfg.rpcUrls).toEqual([...DEFAULT_RPC_URLS]);
    expect(cfg.rpcUrl).toBe(DEFAULT_RPC_URL);
    expect(cfg.network).toBe("mainnet");
    expect(cfg.explorerApi).toBe(DEFAULT_EXPLORER_API);
    expect(cfg.agentWalletDir).toBe("./data/wallets");
    expect(cfg).not.toHaveProperty("maxPlsPerTx");
    expect(cfg).not.toHaveProperty("maxPlsDaily");
    expect(cfg.logLevel).toBe("info");
    expect(cfg.pulseXSubgraphV1).toBe(DEFAULT_PULSEX_SUBGRAPH_V1);
    expect(cfg.pulseXSubgraphV2).toBe(DEFAULT_PULSEX_SUBGRAPH_V2);
    expect(cfg.httpTimeoutMs).toBe(DEFAULT_HTTP_TIMEOUT_MS);
    expect(cfg.httpTransportPort).toBeUndefined();
    expect(cfg.agentWalletMultiprocStrict).toBe(true);
  });

  it("disables wallets without master key when AGENT_WALLET_ENABLED=false", () => {
    const cfg = loadConfig({ AGENT_WALLET_ENABLED: "false" });
    expect(cfg.agentWalletEnabled).toBe(false);
    expect(cfg.agentWalletMasterKey).toBeUndefined();
  });

  it("ignores leftover MAX_PLS env when master key present", () => {
    const cfg = loadConfig({
      AGENT_WALLET_ENABLED: "true",
      AGENT_WALLET_MASTER_KEY: TEST_MASTER_KEY,
      MAX_PLS_PER_TX: "50",
      MAX_PLS_DAILY: "200",
      LOG_LEVEL: "debug",
    });
    expect(cfg.agentWalletEnabled).toBe(true);
    expect(cfg).not.toHaveProperty("maxPlsPerTx");
    expect(cfg).not.toHaveProperty("maxPlsDaily");
    expect(cfg.logLevel).toBe("debug");
  });

  it("fails early when wallets enabled without master key", () => {
    expect(() =>
      loadConfig({
        AGENT_WALLET_ENABLED: "true",
      }),
    ).toThrow(/AGENT_WALLET_MASTER_KEY|MASTER_KEY|CONFIG/i);
    expect(() =>
      loadConfig({
        AGENT_WALLET_ENABLED: "true",
      }),
    ).toThrow(ConfigError);
  });

  it("treats AGENT_WALLET_ENABLED 1/0 and empty as bool", () => {
    expect(
      loadConfig({
        AGENT_WALLET_ENABLED: "1",
        AGENT_WALLET_MASTER_KEY: "b".repeat(64),
      }).agentWalletEnabled,
    ).toBe(true);
    expect(loadConfig({ AGENT_WALLET_ENABLED: "0" }).agentWalletEnabled).toBe(
      false,
    );
    // Empty string is explicit non-true → wallets off (no master key needed)
    expect(loadConfig({ AGENT_WALLET_ENABLED: "" }).agentWalletEnabled).toBe(
      false,
    );
    expect(loadConfig({ AGENT_WALLET_ENABLED: "false" }).agentWalletEnabled).toBe(
      false,
    );
  });

  it("overrides RPC, explorer, wallet dir, master key, timeout", () => {
    const cfg = loadConfig({
      PULSECHAIN_RPC_URL: "https://custom-rpc.example/pls",
      PULSECHAIN_EXPLORER_API: "https://custom-scan.example/api",
      AGENT_WALLET_DIR: "/tmp/agent-wallets",
      AGENT_WALLET_ENABLED: "true",
      AGENT_WALLET_MASTER_KEY: TEST_MASTER_KEY,
      HTTP_TIMEOUT_MS: "12000",
    });
    expect(cfg.rpcUrl).toBe("https://custom-rpc.example/pls");
    expect(cfg.rpcUrls).toEqual(["https://custom-rpc.example/pls"]);
    expect(cfg.explorerApi).toBe("https://custom-scan.example/api");
    expect(cfg.agentWalletDir).toBe("/tmp/agent-wallets");
    expect(cfg.agentWalletMasterKey).toBe(TEST_MASTER_KEY);
    expect(cfg.httpTimeoutMs).toBe(12_000);
    expect(cfg.agentWalletEnabled).toBe(true);
  });

  it("uses official testnet explorer and PulseX subgraphs when NETWORK=testnet", () => {
    const cfg = loadConfig({ PULSECHAIN_NETWORK: "testnet" });
    expect(cfg.network).toBe("testnet");
    expect(cfg.explorerApi).toBe(DEFAULT_TESTNET_EXPLORER_API);
    expect(cfg.pulseXSubgraphV1).toBe(DEFAULT_TESTNET_PULSEX_SUBGRAPH_V1);
    expect(cfg.pulseXSubgraphV2).toBe(DEFAULT_TESTNET_PULSEX_SUBGRAPH_V2);
    expect(cfg.rpcUrls).toEqual([...DEFAULT_TESTNET_RPC_URLS]);
    expect(explorerUiBaseFromApi(cfg.explorerApi)).toBe(DEFAULT_TESTNET_EXPLORER_UI);
  });

  it("derives explorer UI links from PULSECHAIN_EXPLORER_API", () => {
    expect(explorerUiBaseFromApi(DEFAULT_EXPLORER_API)).toBe(DEFAULT_EXPLORER_UI);
    expect(explorerUiHost(DEFAULT_EXPLORER_API)).toBe("scan.pulsechain.com");
    expect(explorerUiBaseFromApi("https://custom-scan.example/api")).toBe(
      "https://custom-scan.example",
    );
    expect(explorerUiBaseFromApi("https://api.explorer.example:8443/api")).toBe(
      "https://explorer.example:8443",
    );
  });

  it("treats empty subgraph env as default public endpoints", () => {
    const cfg = loadConfig({
      AGENT_WALLET_ENABLED: "false",
      PULSEX_SUBGRAPH_V1: "",
      PULSEX_SUBGRAPH_V2: "",
    });
    expect(cfg.pulseXSubgraphV1).toBe(DEFAULT_PULSEX_SUBGRAPH_V1);
    expect(cfg.pulseXSubgraphV2).toBe(DEFAULT_PULSEX_SUBGRAPH_V2);
  });

  it("accepts custom subgraph URLs", () => {
    const cfg = loadConfig({
      AGENT_WALLET_ENABLED: "false",
      PULSEX_SUBGRAPH_V1: "https://example.com/v1",
      PULSEX_SUBGRAPH_V2: "https://example.com/v2",
    });
    expect(cfg.pulseXSubgraphV1).toBe("https://example.com/v1");
    expect(cfg.pulseXSubgraphV2).toBe("https://example.com/v2");
  });

  it("rejects invalid HTTP port", () => {
    expect(() =>
      loadConfig({
        AGENT_WALLET_ENABLED: "false",
        HTTP_TRANSPORT_PORT: "99999",
      }),
    ).toThrow(/HTTP_TRANSPORT_PORT/);
    expect(() =>
      loadConfig({
        AGENT_WALLET_ENABLED: "false",
        HTTP_TRANSPORT_PORT: "0",
      }),
    ).toThrow(/HTTP_TRANSPORT_PORT/);
  });

  it("parses HTTP transport port", () => {
    const cfg = loadConfig({
      AGENT_WALLET_ENABLED: "false",
      HTTP_TRANSPORT_PORT: "3100",
    });
    expect(cfg.httpTransportPort).toBe(3100);
  });

  it("rejects non-numeric timeout env strings with clear ConfigError", () => {
    expect(() =>
      loadConfig({
        AGENT_WALLET_ENABLED: "false",
        HTTP_TIMEOUT_MS: "abc",
      }),
    ).toThrow(/HTTP_TIMEOUT_MS/);
    const cfg = loadConfig({
      AGENT_WALLET_ENABLED: "false",
      MAX_PLS_DAILY: "",
    });
    expect(cfg).not.toHaveProperty("maxPlsDaily");
  });

  it("rejects short MRTR secret when set", () => {
    expect(() =>
      loadConfig({
        AGENT_WALLET_ENABLED: "false",
        AGENT_WALLET_MRTR_SECRET: "too-short",
      }),
    ).toThrow(/MRTR_SECRET|32 bytes/i);
  });

  it("rejects invalid LOG_LEVEL enum", () => {
    expect(() =>
      loadConfig({
        AGENT_WALLET_ENABLED: "false",
        LOG_LEVEL: "verbose" as "info",
      }),
    ).toThrow(/Invalid environment|LOG_LEVEL/i);
  });

  it("rejects invalid RPC URL schemes with actionable message", () => {
    expect(() => parseRpcUrlList("ftp://bad.example")).toThrow(/http/i);
    expect(() =>
      loadConfig({
        AGENT_WALLET_ENABLED: "false",
        PULSECHAIN_RPC_URL: "not-a-url",
      }),
    ).toThrow(/Invalid|RPC/i);
  });

  it("rejects short passphrase master key when wallets enabled", () => {
    expect(() =>
      loadConfig({
        AGENT_WALLET_ENABLED: "true",
        AGENT_WALLET_MASTER_KEY: "short",
      }),
    ).toThrow(/too short|MASTER_KEY|16/i);
    expect(() => assertMasterKeyConfigured("tiny")).toThrow(/too short|16/i);
    expect(() => assertMasterKeyConfigured("ab".repeat(32))).not.toThrow();
    expect(() =>
      assertMasterKeyConfigured("this-is-a-long-enough-passphrase"),
    ).not.toThrow();
  });

  it("rejects scientific notation / hex-looking HTTP_TIMEOUT_MS", () => {
    expect(() =>
      loadConfig({ AGENT_WALLET_ENABLED: "false", HTTP_TIMEOUT_MS: "1e2" }),
    ).toThrow(/plain decimal|scientific|HTTP_TIMEOUT_MS/i);
    expect(() =>
      loadConfig({ AGENT_WALLET_ENABLED: "false", HTTP_TIMEOUT_MS: "0x10" }),
    ).toThrow(/plain decimal|hex|HTTP_TIMEOUT_MS/i);
  });

  it("trims empty AGENT_WALLET_DIR to default", () => {
    const cfg = loadConfig({
      AGENT_WALLET_ENABLED: "false",
      AGENT_WALLET_DIR: "   ",
    });
    expect(cfg.agentWalletDir).toBe("./data/wallets");
  });

  it("AGENT_WALLET_ENFORCE_LEGACY_CAPS env is ignored (no AppConfig field)", () => {
    const cfg = loadConfig({
      AGENT_WALLET_ENABLED: "true",
      AGENT_WALLET_MASTER_KEY: TEST_MASTER_KEY,
      AGENT_WALLET_ENFORCE_LEGACY_CAPS: "true",
    });
    expect(cfg).not.toHaveProperty("agentWalletEnforceLegacyCaps");
  });

  it("AGENT_WALLET_MULTIPROC_STRICT: wallets-on unset/empty → true; explicit false/0 → false; research-only unset → false", () => {
    expect(
      loadConfig({ AGENT_WALLET_ENABLED: "false" }).agentWalletMultiprocStrict,
    ).toBe(false);
    expect(
      loadConfig({
        AGENT_WALLET_ENABLED: "true",
        AGENT_WALLET_MASTER_KEY: TEST_MASTER_KEY,
      }).agentWalletMultiprocStrict,
    ).toBe(true);
    expect(
      loadConfig({
        AGENT_WALLET_ENABLED: "true",
        AGENT_WALLET_MASTER_KEY: TEST_MASTER_KEY,
        AGENT_WALLET_MULTIPROC_STRICT: "",
      }).agentWalletMultiprocStrict,
    ).toBe(true);
    expect(
      loadConfig({
        AGENT_WALLET_ENABLED: "true",
        AGENT_WALLET_MASTER_KEY: TEST_MASTER_KEY,
        AGENT_WALLET_MULTIPROC_STRICT: "false",
      }).agentWalletMultiprocStrict,
    ).toBe(false);
    expect(
      loadConfig({
        AGENT_WALLET_ENABLED: "true",
        AGENT_WALLET_MASTER_KEY: TEST_MASTER_KEY,
        AGENT_WALLET_MULTIPROC_STRICT: "0",
      }).agentWalletMultiprocStrict,
    ).toBe(false);
    expect(
      loadConfig({
        AGENT_WALLET_ENABLED: "true",
        AGENT_WALLET_MASTER_KEY: TEST_MASTER_KEY,
        AGENT_WALLET_MULTIPROC_STRICT: "true",
      }).agentWalletMultiprocStrict,
    ).toBe(true);
    expect(
      loadConfig({
        AGENT_WALLET_ENABLED: "false",
        AGENT_WALLET_MULTIPROC_STRICT: "1",
      }).agentWalletMultiprocStrict,
    ).toBe(true);
  });

  it("wallets + HTTP do not require AGENT_WALLET_MRTR_SECRET; short secret still fails", () => {
    const walletsHttp = loadConfig({
      AGENT_WALLET_ENABLED: "true",
      AGENT_WALLET_MASTER_KEY: TEST_MASTER_KEY,
      HTTP_TRANSPORT_PORT: "3100",
    });
    expect(walletsHttp.httpTransportPort).toBe(3100);
    expect(walletsHttp.agentWalletEnabled).toBe(true);

    const walletsStdio = loadConfig({
      AGENT_WALLET_ENABLED: "true",
      AGENT_WALLET_MASTER_KEY: TEST_MASTER_KEY,
    });
    expect(walletsStdio.httpTransportPort).toBeUndefined();
    expect(walletsStdio.agentWalletEnabled).toBe(true);

    const researchHttp = loadConfig({
      AGENT_WALLET_ENABLED: "false",
      HTTP_TRANSPORT_PORT: "3100",
    });
    expect(researchHttp.httpTransportPort).toBe(3100);
    expect(researchHttp.agentWalletEnabled).toBe(false);
  });
});

describe("formatEnvValidationError", () => {
  it("lists issue paths", () => {
    const schema = z.object({ LOG_LEVEL: z.enum(["info"]) });
    const r = schema.safeParse({ LOG_LEVEL: "nope" });
    expect(r.success).toBe(false);
    if (!r.success) {
      const msg = formatEnvValidationError(r.error);
      expect(msg).toMatch(/LOG_LEVEL/);
      expect(msg).toMatch(/\.env\.example/);
    }
  });
});
