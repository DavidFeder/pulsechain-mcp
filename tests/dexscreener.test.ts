/**
 * DexScreener client + tools — drives shipped URL builders, normalization,
 * and fail-soft HTTP boundary (mocked fetch only).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppError } from "../src/utils/errors.js";
import { resetToolRegistry } from "../src/tools/define.js";
import {
  dexScreenerChainArgsSchema,
  registerDexScreenerTools,
  resolveDexScreenerChainId,
} from "../src/tools/analytics/dexscreener.js";
import {
  BRIDGED_DAI_ADDRESS,
  EHEX_ADDRESS,
  EHEX_MAJOR_PAIR_ADDRESS,
  EUSDC_MAJOR_PAIR_ADDRESS,
  EUSDT_MAJOR_PAIR_ADDRESS,
  EWBTC_ADDRESS,
  FORK_DAI_ADDRESS,
  HEX_ADDRESS,
  PLSX_ADDRESS,
  PWBTC_ADDRESS,
  USDC_FROM_ETH_ADDRESS,
  USDT_FROM_ETH_ADDRESS,
} from "../src/constants.js";
import {
  DEFAULT_DEXSCREENER_CHAIN,
  DEXSCREENER_API_BASE,
  DEXSCREENER_PULSECHAIN_ID,
  DEXSCREENER_SEARCH_GUIDANCE,
  buildCatalogSearchCoverage,
  buildDexScreenerAdsLatestUrl,
  buildDexScreenerBoostsLatestUrl,
  buildDexScreenerBoostsTopUrl,
  buildDexScreenerCommunityTakeoversUrl,
  buildDexScreenerOrdersUrl,
  buildDexScreenerPairUrl,
  buildDexScreenerProfilesLatestUrl,
  buildDexScreenerSearchUrl,
  buildDexScreenerTokenPairsUrl,
  buildDexScreenerTokensUrl,
  getDexScreenerBoostsLatest,
  getDexScreenerProfilesLatest,
  getDexScreenerTokens,
  composeSearchGuidance,
  dexscreenerGetJson,
  extractPairsFromResponse,
  filterPairsByChain,
  getDexScreenerPair,
  getDexScreenerTokenPairs,
  normalizeDexScreenerPair,
  rankAndAnnotateSearchPairs,
  resetDexScreenerSpacing,
  searchDexScreenerPairs,
} from "../src/data/dexscreener.js";

const SAMPLE_PAIR = {
  chainId: "pulsechain",
  dexId: "pulsex",
  url: "https://dexscreener.com/pulsechain/0xabc",
  pairAddress: "0x708E379EC15Be00abf1aC827aF6cFf615945dB61",
  labels: ["v2"],
  baseToken: {
    address: PLSX_ADDRESS,
    name: "PulseX",
    symbol: "PLSX",
  },
  quoteToken: {
    address: "0xA1077a294dDE1B09bB078844df40758a5D0f9a27",
    name: "Wrapped Pulse",
    symbol: "WPLS",
  },
  priceNative: "1.0",
  priceUsd: "0.00001",
  txns: { h24: { buys: 10, sells: 5 } },
  volume: { h24: 1000 },
  priceChange: { h24: 1.5 },
  liquidity: { usd: 50000, base: 1e12, quote: 1e12 },
  fdv: 1e6,
  marketCap: 1e6,
  pairCreatedAt: 1680000000000,
};

const SAMPLE_DAI_PAIR = {
  ...SAMPLE_PAIR,
  pairAddress: "0x1111111111111111111111111111111111111111",
  baseToken: {
    address: BRIDGED_DAI_ADDRESS,
    name: "Dai Stablecoin from Ethereum",
    symbol: "DAI",
  },
  quoteToken: {
    address: FORK_DAI_ADDRESS,
    name: "Dai Stablecoin",
    symbol: "DAI",
  },
};

afterEach(() => {
  resetDexScreenerSpacing();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("DexScreener URL builders (shipped)", () => {
  it("search URL uses /latest/dex/search and encodes query", () => {
    const url = buildDexScreenerSearchUrl("PLSX");
    expect(url).toBe(
      `${DEXSCREENER_API_BASE}/latest/dex/search?q=PLSX`,
    );
    expect(buildDexScreenerSearchUrl("eHEX WPLS")).toContain(
      "q=eHEX+WPLS",
    );
  });

  it("pair URL defaults path with pulsechain chain id", () => {
    const pair = "0x708E379EC15Be00abf1aC827aF6cFf615945dB61";
    const url = buildDexScreenerPairUrl(DEFAULT_DEXSCREENER_CHAIN, pair);
    expect(url).toBe(
      `${DEXSCREENER_API_BASE}/latest/dex/pairs/pulsechain/${pair}`,
    );
    expect(DEXSCREENER_PULSECHAIN_ID).toBe("pulsechain");
  });

  it("token-pairs and tokens URLs use v1 paths", () => {
    const token = PLSX_ADDRESS;
    expect(buildDexScreenerTokenPairsUrl("pulsechain", token)).toBe(
      `${DEXSCREENER_API_BASE}/token-pairs/v1/pulsechain/${token}`,
    );
    expect(buildDexScreenerTokensUrl("pulsechain", [token, HEX_ADDRESS])).toBe(
      `${DEXSCREENER_API_BASE}/tokens/v1/pulsechain/${encodeURIComponent(`${token},${HEX_ADDRESS}`)}`,
    );
    expect(buildDexScreenerBoostsLatestUrl()).toBe(
      `${DEXSCREENER_API_BASE}/token-boosts/latest/v1`,
    );
    expect(buildDexScreenerBoostsTopUrl()).toBe(
      `${DEXSCREENER_API_BASE}/token-boosts/top/v1`,
    );
    expect(buildDexScreenerProfilesLatestUrl()).toBe(
      `${DEXSCREENER_API_BASE}/token-profiles/latest/v1`,
    );
    expect(buildDexScreenerCommunityTakeoversUrl()).toBe(
      `${DEXSCREENER_API_BASE}/community-takeovers/latest/v1`,
    );
    expect(buildDexScreenerAdsLatestUrl()).toBe(
      `${DEXSCREENER_API_BASE}/ads/latest/v1`,
    );
    expect(buildDexScreenerOrdersUrl("ethereum", token)).toBe(
      `${DEXSCREENER_API_BASE}/orders/v1/ethereum/${token}`,
    );
  });
});

describe("normalizeDexScreenerPair / extract / filter (shipped)", () => {
  it("normalizes pair and attaches origin labels for known tokens", () => {
    const n = normalizeDexScreenerPair(SAMPLE_DAI_PAIR)!;
    expect(n).not.toBeNull();
    expect(n.chainId).toBe("pulsechain");
    expect(n.baseToken.origin?.token_origin).toBe("bridged");
    expect(n.baseToken.origin?.is_bridged_dai).toBe(true);
    expect(n.quoteToken.origin?.is_fork_dai).toBe(true);
    expect(n.quoteToken.origin?.do_not_treat_as_usd_stable).toBe(true);
    expect(n.liquidity?.usd).toBe(50000);
  });

  it("extracts pairs from { pairs } envelope and raw array", () => {
    expect(extractPairsFromResponse({ pairs: [SAMPLE_PAIR] })).toHaveLength(1);
    expect(extractPairsFromResponse([SAMPLE_PAIR, SAMPLE_PAIR])).toHaveLength(2);
    expect(extractPairsFromResponse({ pair: SAMPLE_PAIR })).toHaveLength(1);
    expect(extractPairsFromResponse(null)).toEqual([]);
  });

  it("filters to pulsechain only", () => {
    const eth = normalizeDexScreenerPair({
      ...SAMPLE_PAIR,
      chainId: "ethereum",
      pairAddress: "0x2222222222222222222222222222222222222222",
    })!;
    const pls = normalizeDexScreenerPair(SAMPLE_PAIR)!;
    const filtered = filterPairsByChain([eth, pls], "pulsechain");
    expect(filtered).toHaveLength(1);
    expect(filtered[0]!.chainId).toBe("pulsechain");
  });

  it("returns null for malformed pair", () => {
    expect(normalizeDexScreenerPair({})).toBeNull();
    expect(normalizeDexScreenerPair(null)).toBeNull();
  });
});

describe("dexscreenerGetJson fail-soft (shipped HTTP path)", () => {
  const cfg = { httpTimeoutMs: 5_000 };

  it("returns body on HTTP 200", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ pairs: [SAMPLE_PAIR] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const res = await dexscreenerGetJson(
      buildDexScreenerSearchUrl("PLSX"),
      cfg,
      { fetchImpl: fetchImpl as unknown as typeof fetch, skipSpacing: true },
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect((res.body as { pairs: unknown[] }).pairs).toHaveLength(1);
    }
    expect(fetchImpl).toHaveBeenCalledOnce();
    const calledUrl = String(fetchImpl.mock.calls[0]![0]);
    expect(calledUrl).toContain("/latest/dex/search?q=PLSX");
  });

  it("soft-fails on HTTP 429", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("rate", { status: 429 }),
    );
    const res = await dexscreenerGetJson(
      buildDexScreenerSearchUrl("x"),
      cfg,
      { fetchImpl: fetchImpl as unknown as typeof fetch, skipSpacing: true },
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(429);
      expect(res.reason).toMatch(/rate limit|429/i);
    }
  });

  it("soft-fails on network error", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("ECONNREFUSED");
    });
    const res = await dexscreenerGetJson(
      buildDexScreenerSearchUrl("x"),
      cfg,
      { fetchImpl: fetchImpl as unknown as typeof fetch, skipSpacing: true },
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toMatch(/network|ECONNREFUSED/i);
    }
  });

  it("soft-fails on HTTP 500", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("err", { status: 500 }),
    );
    const res = await dexscreenerGetJson(
      buildDexScreenerPairUrl("pulsechain", SAMPLE_PAIR.pairAddress),
      cfg,
      { fetchImpl: fetchImpl as unknown as typeof fetch, skipSpacing: true },
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(500);
      expect(res.reason).toMatch(/HTTP 500/);
    }
  });
});

describe("rankAndAnnotateSearchPairs (shipped spoof-aware search)", () => {
  const SPOOF_DAI = "0xf598cb1d27fb2c5c731f535ad6c1d0ec5efe1320";
  const SPOOF_HEX = "0x55c50875e890c7ee5621480bab02511c380e12c6";

  it("ranks catalogued same-symbol ahead of unknown low-liq spoof and annotates spoof", () => {
    const spoofRaw = {
      chainId: "pulsechain",
      dexId: "pulsex",
      url: "https://dexscreener.com/pulsechain/0xspoof",
      pairAddress: "0xeC052d46D3115DF7F6058160Cd0b87b272201341",
      baseToken: {
        address: SPOOF_DAI,
        name: "DAI",
        symbol: "DAI",
      },
      quoteToken: {
        address: "0xA1077a294dDE1B09bB078844df40758a5D0f9a27",
        name: "Wrapped Pulse",
        symbol: "WPLS",
      },
      liquidity: { usd: 32_000 },
      priceUsd: "0.00019",
    };
    const knownRaw = {
      ...SAMPLE_DAI_PAIR,
      pairAddress: "0xB2893ceA8080bF43b7b60B589EDaAb5211D98F23",
      baseToken: {
        address: BRIDGED_DAI_ADDRESS,
        name: "Dai Stablecoin from Ethereum",
        symbol: "DAI",
      },
      quoteToken: {
        address: "0xA1077a294dDE1B09bB078844df40758a5D0f9a27",
        name: "Wrapped Pulse",
        symbol: "WPLS",
      },
      liquidity: { usd: 80_000 },
    };
    // Spoof first in input order (upstream ranking); catalog must win after rank
    const input = [
      normalizeDexScreenerPair(spoofRaw)!,
      normalizeDexScreenerPair(knownRaw)!,
    ];
    expect(input[0]!.baseToken.origin).toBeUndefined();
    expect(input[1]!.baseToken.origin?.is_bridged_dai).toBe(true);

    const { pairs, symbol_collisions } = rankAndAnnotateSearchPairs(input);

    expect(pairs).toHaveLength(2);
    // Known catalogued DAI pair first
    expect(pairs[0]!.baseToken.address.toLowerCase()).toBe(
      BRIDGED_DAI_ADDRESS.toLowerCase(),
    );
    expect(pairs[0]!.baseToken.origin?.token_origin).toBe("bridged");
    // Spoof never gets fabricated origin
    expect(pairs[1]!.baseToken.origin).toBeUndefined();
    expect(pairs[1]!.baseToken.address.toLowerCase()).toBe(SPOOF_DAI);
    expect(pairs[1]!.search_flags?.symbol_collision).toBe(true);
    expect(pairs[1]!.search_flags?.ticker_spoof_risk).toBe("high");
    expect(pairs[1]!.search_flags?.demoted).toBe(true);
    expect(pairs[1]!.search_flags?.prefer_address_tools).toBe(true);
    expect(pairs[1]!.search_flags?.reason).toMatch(/catalog|spoof|address/i);

    const daiCol = symbol_collisions.find((c) => c.symbol === "DAI");
    expect(daiCol).toBeDefined();
    expect(daiCol!.known_catalog_addresses).toContain(
      BRIDGED_DAI_ADDRESS.toLowerCase(),
    );
    expect(daiCol!.unknown_addresses).toContain(SPOOF_DAI.toLowerCase());
  });

  it("does not drop discovery pairs (only demotes/annotates)", () => {
    const a = normalizeDexScreenerPair({
      chainId: "pulsechain",
      dexId: "pulsex",
      url: "u",
      pairAddress: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      baseToken: { address: SPOOF_HEX, name: "HEX", symbol: "HEX" },
      quoteToken: {
        address: "0xA1077a294dDE1B09bB078844df40758a5D0f9a27",
        name: "WPLS",
        symbol: "WPLS",
      },
      liquidity: { usd: 1000 },
    })!;
    const b = normalizeDexScreenerPair({
      chainId: "pulsechain",
      dexId: "pulsex",
      url: "u2",
      pairAddress: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      baseToken: {
        address: HEX_ADDRESS,
        name: "HEX",
        symbol: "HEX",
      },
      quoteToken: {
        address: "0xA1077a294dDE1B09bB078844df40758a5D0f9a27",
        name: "WPLS",
        symbol: "WPLS",
      },
      liquidity: { usd: 500_000 },
    })!;
    const { pairs } = rankAndAnnotateSearchPairs([a, b]);
    expect(pairs).toHaveLength(2);
    expect(pairs[0]!.baseToken.address.toLowerCase()).toBe(
      HEX_ADDRESS.toLowerCase(),
    );
    expect(pairs[0]!.baseToken.origin?.is_phex).toBe(true);
    expect(pairs[1]!.search_flags?.ticker_spoof_risk).toBeDefined();
  });

  it("annotates multi-unknown same-symbol without inventing origin", () => {
    const u1 = normalizeDexScreenerPair({
      chainId: "pulsechain",
      dexId: "x",
      url: "u",
      pairAddress: "0x1111111111111111111111111111111111111111",
      baseToken: {
        address: "0x11111111111111111111111111111111111111aa",
        name: "X",
        symbol: "FOO",
      },
      quoteToken: {
        address: "0xA1077a294dDE1B09bB078844df40758a5D0f9a27",
        name: "WPLS",
        symbol: "WPLS",
      },
      liquidity: { usd: 500 },
    })!;
    const u2 = normalizeDexScreenerPair({
      chainId: "pulsechain",
      dexId: "x",
      url: "u",
      pairAddress: "0x2222222222222222222222222222222222222222",
      baseToken: {
        address: "0x22222222222222222222222222222222222222bb",
        name: "X",
        symbol: "FOO",
      },
      quoteToken: {
        address: "0xA1077a294dDE1B09bB078844df40758a5D0f9a27",
        name: "WPLS",
        symbol: "WPLS",
      },
      liquidity: { usd: 900 },
    })!;
    const { pairs, symbol_collisions } = rankAndAnnotateSearchPairs([u1, u2]);
    expect(pairs).toHaveLength(2);
    for (const p of pairs) {
      expect(p.baseToken.origin).toBeUndefined();
      expect(p.search_flags?.symbol_collision).toBe(true);
      expect(p.search_flags?.ticker_spoof_risk).toBeDefined();
    }
    expect(symbol_collisions.some((c) => c.symbol === "FOO")).toBe(true);
  });
});

describe("buildCatalogSearchCoverage (missing canonical / spoof-dominated)", () => {
  const SPOOF_DAI = "0xf598cb1d27fb2c5c731f535ad6c1d0ec5efe1320";
  const SPOOF_USDC = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  const SPOOF_WBTC = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

  it("flags missing bridged DAI when upstream is spoof-only and recommends address follow-ups", () => {
    const spoofOnly = rankAndAnnotateSearchPairs([
      normalizeDexScreenerPair({
        chainId: "pulsechain",
        dexId: "pulsex",
        url: "u",
        pairAddress: "0xeC052d46D3115DF7F6058160Cd0b87b272201341",
        baseToken: {
          address: SPOOF_DAI,
          name: "DAI",
          symbol: "DAI",
        },
        quoteToken: {
          address: FORK_DAI_ADDRESS,
          name: "pDAI",
          symbol: "DAI",
        },
        liquidity: { usd: 32_000 },
      })!,
    ]);

    const { catalog_coverage, recommended_address_followups } =
      buildCatalogSearchCoverage("DAI", spoofOnly.pairs);

    expect(catalog_coverage).not.toBeNull();
    expect(catalog_coverage!.query_matched_catalog).toBe(true);
    expect(catalog_coverage!.canonical_missing_from_upstream).toBe(true);
    expect(catalog_coverage!.spoof_dominated).toBe(true);
    expect(catalog_coverage!.note).toMatch(
      /missing|omits|spoof-dominated|canonical|address/i,
    );
    // Bridged DAI must be recommended — never invent a pair row for it
    expect(
      recommended_address_followups.some(
        (f) =>
          f.address.toLowerCase() === BRIDGED_DAI_ADDRESS.toLowerCase() &&
          f.preferred_tool === "dexscreener_token_pairs",
      ),
    ).toBe(true);
    expect(recommended_address_followups[0]!.reason).toMatch(
      /missing|canonical|dexscreener_token_pairs|address/i,
    );
    // Guidance composition includes follow-ups without fabricating pairs
    const guidance = composeSearchGuidance(
      DEXSCREENER_SEARCH_GUIDANCE,
      catalog_coverage,
      recommended_address_followups,
    );
    expect(guidance).toMatch(/bridged DAI|0xefD7|dexscreener_token_pairs/i);
    expect(guidance).toMatch(/discovery-only|never invent/i);
    // No invented pair addresses in follow-ups beyond catalog
    for (const f of recommended_address_followups) {
      expect(f.address).toMatch(/^0x[a-fA-F0-9]{40}$/);
      expect(f.preferred_tool).toBe("dexscreener_token_pairs");
    }
  });

  it("does not claim missing when bridged DAI is present in results", () => {
    const withCanonical = rankAndAnnotateSearchPairs([
      normalizeDexScreenerPair({
        chainId: "pulsechain",
        dexId: "pulsex",
        url: "u",
        pairAddress: "0xB2893ceA8080bF43b7b60B589EDaAb5211D98F23",
        baseToken: {
          address: BRIDGED_DAI_ADDRESS,
          name: "Dai Stablecoin from Ethereum",
          symbol: "DAI",
        },
        quoteToken: {
          address: "0xA1077a294dDE1B09bB078844df40758a5D0f9a27",
          name: "WPLS",
          symbol: "WPLS",
        },
        liquidity: { usd: 100_000 },
      })!,
    ]);
    const { catalog_coverage, recommended_address_followups } =
      buildCatalogSearchCoverage("DAI", withCanonical.pairs);
    expect(catalog_coverage).not.toBeNull();
    expect(catalog_coverage!.canonical_missing_from_upstream).toBe(false);
    expect(catalog_coverage!.spoof_dominated).toBe(false);
    expect(recommended_address_followups).toHaveLength(0);
  });

  it("returns null coverage for unknown symbols (no catalog expansion)", () => {
    const { catalog_coverage, recommended_address_followups } =
      buildCatalogSearchCoverage("MEMECOINXYZ", []);
    expect(catalog_coverage).toBeNull();
    expect(recommended_address_followups).toHaveLength(0);
  });

  it("USDC spoof-dominated search recommends eUSDC token + known major pair (no fabricated rows)", () => {
    const spoofOnly = rankAndAnnotateSearchPairs([
      normalizeDexScreenerPair({
        chainId: "pulsechain",
        dexId: "pulsex",
        url: "u",
        pairAddress: "0xcccccccccccccccccccccccccccccccccccccccc",
        baseToken: {
          address: SPOOF_USDC,
          name: "Fake USDC",
          symbol: "USDC",
        },
        quoteToken: {
          address: "0xA1077a294dDE1B09bB078844df40758a5D0f9a27",
          name: "WPLS",
          symbol: "WPLS",
        },
        liquidity: { usd: 1_000 },
      })!,
    ]);

    const { catalog_coverage, recommended_address_followups } =
      buildCatalogSearchCoverage("USDC", spoofOnly.pairs);

    expect(catalog_coverage).not.toBeNull();
    expect(catalog_coverage!.canonical_missing_from_upstream).toBe(true);
    expect(catalog_coverage!.spoof_dominated).toBe(true);

    const tokenFollow = recommended_address_followups.find(
      (f) =>
        f.address.toLowerCase() === USDC_FROM_ETH_ADDRESS.toLowerCase() &&
        f.preferred_tool === "dexscreener_token_pairs",
    );
    expect(tokenFollow).toBeDefined();
    expect(tokenFollow!.display_name).toMatch(/eUSDC|bridged USDC/i);

    const pairFollow = recommended_address_followups.find(
      (f) =>
        f.address.toLowerCase() === EUSDC_MAJOR_PAIR_ADDRESS.toLowerCase() &&
        f.preferred_tool === "dexscreener_pair",
    );
    expect(pairFollow).toBeDefined();
    expect(pairFollow!.role).toBe("known_major_pair_guidance");
    expect(pairFollow!.reason).toMatch(/guidance|not a fabricated/i);
    // v0.1.36 regression: never recommend the stale pHEX/WPLS pair as eUSDC major
    expect(
      recommended_address_followups.some(
        (f) =>
          f.address.toLowerCase() ===
          "0x8c357be2cf2c1de1c4dca8aea0af1529f789976b",
      ),
    ).toBe(false);
    expect(EUSDC_MAJOR_PAIR_ADDRESS.toLowerCase()).toBe(
      "0x3225e3b0d3c6b97ec9848f7b40bb3030e5497709",
    );

    // No invented pair rows beyond catalog token + known major pair
    for (const f of recommended_address_followups) {
      expect(f.address).toMatch(/^0x[a-fA-F0-9]{40}$/);
      expect(["dexscreener_token_pairs", "dexscreener_pair"]).toContain(
        f.preferred_tool,
      );
    }
  });

  it("EUSDT missing-canonical recommends eUSDT token + major pair", () => {
    const { catalog_coverage, recommended_address_followups } =
      buildCatalogSearchCoverage("EUSDT", []);
    expect(catalog_coverage).not.toBeNull();
    expect(catalog_coverage!.canonical_missing_from_upstream).toBe(true);
    expect(
      recommended_address_followups.some(
        (f) =>
          f.address.toLowerCase() === USDT_FROM_ETH_ADDRESS.toLowerCase() &&
          f.preferred_tool === "dexscreener_token_pairs",
      ),
    ).toBe(true);
    expect(
      recommended_address_followups.some(
        (f) =>
          f.address.toLowerCase() === EUSDT_MAJOR_PAIR_ADDRESS.toLowerCase() &&
          f.preferred_tool === "dexscreener_pair",
      ),
    ).toBe(true);
  });

  it("EHEX missing recommends eHEX token + major pair; does not invent rows", () => {
    const { recommended_address_followups } = buildCatalogSearchCoverage(
      "EHEX",
      [],
    );
    expect(
      recommended_address_followups.some(
        (f) =>
          f.address.toLowerCase() === EHEX_ADDRESS.toLowerCase() &&
          f.preferred_tool === "dexscreener_token_pairs",
      ),
    ).toBe(true);
    expect(
      recommended_address_followups.some(
        (f) =>
          f.address.toLowerCase() === EHEX_MAJOR_PAIR_ADDRESS.toLowerCase() &&
          f.preferred_tool === "dexscreener_pair",
      ),
    ).toBe(true);
  });

  it("WBTC spoof-dominated recommends eWBTC; PWBTC sibling when primary missing", () => {
    const spoofOnly = rankAndAnnotateSearchPairs([
      normalizeDexScreenerPair({
        chainId: "pulsechain",
        dexId: "pulsex",
        url: "u",
        pairAddress: "0xdddddddddddddddddddddddddddddddddddddddd",
        baseToken: {
          address: SPOOF_WBTC,
          name: "Fake WBTC",
          symbol: "WBTC",
        },
        quoteToken: {
          address: "0xA1077a294dDE1B09bB078844df40758a5D0f9a27",
          name: "WPLS",
          symbol: "WPLS",
        },
        liquidity: { usd: 500 },
      })!,
    ]);
    const { catalog_coverage, recommended_address_followups } =
      buildCatalogSearchCoverage("WBTC", spoofOnly.pairs);
    expect(catalog_coverage!.canonical_missing_from_upstream).toBe(true);
    expect(catalog_coverage!.spoof_dominated).toBe(true);
    expect(
      recommended_address_followups.some(
        (f) => f.address.toLowerCase() === EWBTC_ADDRESS.toLowerCase(),
      ),
    ).toBe(true);
    // Sibling pWBTC also recommended when primary missing (dual-asset family)
    expect(
      recommended_address_followups.some(
        (f) => f.address.toLowerCase() === PWBTC_ADDRESS.toLowerCase(),
      ),
    ).toBe(true);
  });

  it("does not force follow-ups when eUSDC is already present", () => {
    const withCanonical = rankAndAnnotateSearchPairs([
      normalizeDexScreenerPair({
        chainId: "pulsechain",
        dexId: "pulsex",
        url: "u",
        pairAddress: EUSDC_MAJOR_PAIR_ADDRESS,
        baseToken: {
          address: USDC_FROM_ETH_ADDRESS,
          name: "USD Coin from Ethereum",
          symbol: "USDC",
        },
        quoteToken: {
          address: "0xA1077a294dDE1B09bB078844df40758a5D0f9a27",
          name: "WPLS",
          symbol: "WPLS",
        },
        liquidity: { usd: 200_000 },
      })!,
    ]);
    const { catalog_coverage, recommended_address_followups } =
      buildCatalogSearchCoverage("USDC", withCanonical.pairs);
    expect(catalog_coverage!.canonical_missing_from_upstream).toBe(false);
    expect(recommended_address_followups).toHaveLength(0);
  });
});

describe("high-level search / pair / token pairs (shipped)", () => {
  const cfg = { httpTimeoutMs: 5_000 };

  it("searchDexScreenerPairs filters to pulsechain and returns structured data", async () => {
    const ethPair = { ...SAMPLE_PAIR, chainId: "ethereum", pairAddress: "0x3333333333333333333333333333333333333333" };
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ pairs: [SAMPLE_PAIR, ethPair] }), {
          status: 200,
        }),
    );
    const result = await searchDexScreenerPairs(cfg, "PLSX", {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      skipSpacing: true,
      pulsechainOnly: true,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.chainId).toBe("pulsechain");
      expect(result.pulsechainOnly).toBe(true);
      expect(result.data.query).toBe("PLSX");
      expect(result.data.pairs).toHaveLength(1);
      expect(result.data.pairs[0]!.baseToken.symbol).toBe("PLSX");
      expect(result.data.discovery_only).toBe(true);
      expect(result.data.guidance).toBe(DEXSCREENER_SEARCH_GUIDANCE);
      expect(Array.isArray(result.data.symbol_collisions)).toBe(true);
    }
  });

  it("searchDexScreenerPairs ranks spoof behind catalog via full shipped path", async () => {
    const spoofPair = {
      chainId: "pulsechain",
      dexId: "pulsex",
      url: "https://dexscreener.com/pulsechain/spoof",
      pairAddress: "0xeC052d46D3115DF7F6058160Cd0b87b272201341",
      baseToken: {
        address: "0xf598cb1d27fb2c5c731f535ad6c1d0ec5efe1320",
        name: "DAI",
        symbol: "DAI",
      },
      quoteToken: {
        address: "0xA1077a294dDE1B09bB078844df40758a5D0f9a27",
        name: "Wrapped Pulse",
        symbol: "WPLS",
      },
      liquidity: { usd: 32_000 },
      priceUsd: "0.00019",
    };
    const knownPair = {
      chainId: "pulsechain",
      dexId: "pulsex",
      url: "https://dexscreener.com/pulsechain/known",
      pairAddress: "0xB2893ceA8080bF43b7b60B589EDaAb5211D98F23",
      baseToken: {
        address: BRIDGED_DAI_ADDRESS,
        name: "Dai Stablecoin from Ethereum",
        symbol: "DAI",
      },
      quoteToken: {
        address: "0xA1077a294dDE1B09bB078844df40758a5D0f9a27",
        name: "Wrapped Pulse",
        symbol: "WPLS",
      },
      liquidity: { usd: 100_000 },
    };
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ pairs: [spoofPair, knownPair] }), {
          status: 200,
        }),
    );
    const result = await searchDexScreenerPairs(cfg, "DAI", {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      skipSpacing: true,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.pairs[0]!.baseToken.address.toLowerCase()).toBe(
        BRIDGED_DAI_ADDRESS.toLowerCase(),
      );
      expect(result.data.pairs[0]!.baseToken.origin?.is_bridged_dai).toBe(true);
      const spoof = result.data.pairs.find(
        (p) =>
          p.baseToken.address.toLowerCase() ===
          "0xf598cb1d27fb2c5c731f535ad6c1d0ec5efe1320",
      );
      expect(spoof).toBeDefined();
      expect(spoof!.baseToken.origin).toBeUndefined();
      expect(spoof!.search_flags?.ticker_spoof_risk).toBe("high");
      expect(result.data.symbol_collisions.some((c) => c.symbol === "DAI")).toBe(
        true,
      );
      // Canonical present → no missing-canonical follow-ups
      expect(result.data.catalog_coverage?.canonical_missing_from_upstream).toBe(
        false,
      );
      expect(result.data.recommended_address_followups).toBeUndefined();
    }
  });

  it("searchDexScreenerPairs surfaces missing bridged DAI when upstream is spoof-only", async () => {
    const spoofPair = {
      chainId: "pulsechain",
      dexId: "pulsex",
      url: "https://dexscreener.com/pulsechain/spoof",
      pairAddress: "0xeC052d46D3115DF7F6058160Cd0b87b272201341",
      baseToken: {
        address: "0xf598cb1d27fb2c5c731f535ad6c1d0ec5efe1320",
        name: "DAI",
        symbol: "DAI",
      },
      quoteToken: {
        address: "0xA1077a294dDE1B09bB078844df40758a5D0f9a27",
        name: "Wrapped Pulse",
        symbol: "WPLS",
      },
      liquidity: { usd: 32_000 },
      priceUsd: "0.00019",
    };
    // pDAI as quote only (fork present) but bridged still missing — live residual
    const pDaiQuotePair = {
      chainId: "pulsechain",
      dexId: "pulsex",
      url: "https://dexscreener.com/pulsechain/pdai-q",
      pairAddress: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      baseToken: {
        address: "0xf598cb1d27fb2c5c731f535ad6c1d0ec5efe1320",
        name: "DAI",
        symbol: "DAI",
      },
      quoteToken: {
        address: FORK_DAI_ADDRESS,
        name: "Dai Stablecoin",
        symbol: "DAI",
      },
      liquidity: { usd: 50_000 },
    };
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ pairs: [spoofPair, pDaiQuotePair] }), {
          status: 200,
        }),
    );
    const result = await searchDexScreenerPairs(cfg, "DAI", {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      skipSpacing: true,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      // Still discovery pairs only — no invented bridged-DAI pair row
      expect(
        result.data.pairs.every(
          (p) =>
            p.baseToken.address.toLowerCase() !==
              BRIDGED_DAI_ADDRESS.toLowerCase() &&
            p.quoteToken.address.toLowerCase() !==
              BRIDGED_DAI_ADDRESS.toLowerCase(),
        ),
      ).toBe(true);
      expect(result.data.catalog_coverage?.canonical_missing_from_upstream).toBe(
        true,
      );
      expect(result.data.catalog_coverage?.spoof_dominated).toBe(true);
      expect(result.data.guidance).toMatch(
        /missing|omits|spoof-dominated|canonical|dexscreener_token_pairs/i,
      );
      expect(result.data.recommended_address_followups).toBeDefined();
      const bridgedFollow = result.data.recommended_address_followups!.find(
        (f) => f.address.toLowerCase() === BRIDGED_DAI_ADDRESS.toLowerCase(),
      );
      expect(bridgedFollow).toBeDefined();
      expect(bridgedFollow!.preferred_tool).toBe("dexscreener_token_pairs");
      expect(bridgedFollow!.display_name).toMatch(/bridged DAI/i);
    }
  });

  it("getDexScreenerTokenPairs does not attach search_flags (address path)", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ pairs: [SAMPLE_DAI_PAIR] }), {
          status: 200,
        }),
    );
    const result = await getDexScreenerTokenPairs(cfg, BRIDGED_DAI_ADDRESS, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      skipSpacing: true,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.pairs[0]!.baseToken.origin?.is_bridged_dai).toBe(true);
      expect(result.data.pairs[0]!.search_flags).toBeUndefined();
      // no discovery_only on address tools
      expect(
        (result.data as { discovery_only?: boolean }).discovery_only,
      ).toBeUndefined();
    }
  });

  it("search soft-fails on empty query without calling fetch", async () => {
    const fetchImpl = vi.fn();
    const result = await searchDexScreenerPairs(cfg, "  ", {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      skipSpacing: true,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/empty/i);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("getDexScreenerPair builds pair URL and returns first pair", async () => {
    const fetchImpl = vi.fn(
      async (url: string) => {
        expect(String(url)).toContain("/latest/dex/pairs/pulsechain/");
        return new Response(JSON.stringify({ pairs: [SAMPLE_PAIR] }), {
          status: 200,
        });
      },
    );
    const result = await getDexScreenerPair(cfg, SAMPLE_PAIR.pairAddress, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      skipSpacing: true,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.pair?.pairAddress).toBe(SAMPLE_PAIR.pairAddress);
    }
  });

  it("keeps a published boost count on Ethereum and omits it on PulseChain", async () => {
    const boosted = {
      ...SAMPLE_PAIR,
      chainId: "ethereum",
      boosts: { active: 0 },
    };
    const fetchImpl = vi.fn(async () => {
      return new Response(JSON.stringify({ pair: boosted }), { status: 200 });
    });
    const pulse = await getDexScreenerPair(cfg, SAMPLE_PAIR.pairAddress, {
      chainId: "pulsechain",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      skipSpacing: true,
    });
    expect(pulse.ok).toBe(true);
    if (pulse.ok) {
      expect(pulse.data.pair).not.toHaveProperty("boostsActive");
    }
    const eth = await getDexScreenerPair(cfg, SAMPLE_PAIR.pairAddress, {
      chainId: "ethereum",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      skipSpacing: true,
    });
    expect(eth.ok).toBe(true);
    if (eth.ok) {
      expect(eth.data.pair?.boostsActive).toBe(0);
    }
    const missing = await getDexScreenerPair(cfg, SAMPLE_PAIR.pairAddress, {
      chainId: "ethereum",
      fetchImpl: vi.fn(async () => {
        return new Response(
          JSON.stringify({ pair: { ...SAMPLE_PAIR, chainId: "ethereum", boosts: { active: "nope" } } }),
          { status: 200 },
        );
      }) as unknown as typeof fetch,
      skipSpacing: true,
    });
    expect(missing.ok).toBe(true);
    if (missing.ok) {
      expect(missing.data.pair).not.toHaveProperty("boostsActive");
    }
  });

  it("getDexScreenerTokenPairs rejects bad address soft", async () => {
    const result = await getDexScreenerTokenPairs(cfg, "not-an-address", {
      skipSpacing: true,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/0x/i);
  });

  it("getDexScreenerTokenPairs returns pools for token", async () => {
    const ehexPair = {
      ...SAMPLE_PAIR,
      baseToken: {
        address: EHEX_ADDRESS,
        name: "HEX from Ethereum",
        symbol: "eHEX",
      },
    };
    const fetchImpl = vi.fn(
      async (url: string) => {
        expect(String(url)).toContain(
          `/token-pairs/v1/pulsechain/${EHEX_ADDRESS}`,
        );
        return new Response(JSON.stringify([ehexPair]), { status: 200 });
      },
    );
    const result = await getDexScreenerTokenPairs(cfg, EHEX_ADDRESS, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      skipSpacing: true,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.pairs[0]!.baseToken.origin?.is_ehex).toBe(true);
      expect(result.data.pairs[0]!.baseToken.origin?.token_origin).toBe(
        "bridged",
      );
    }
  });
});

describe("DexScreener chain selector", () => {
  const cfg = { httpTimeoutMs: 5_000 };

  afterEach(() => {
    resetToolRegistry();
  });

  it("keeps an omitted chain on pulsechain and still honors chainId", () => {
    expect(resolveDexScreenerChainId(dexScreenerChainArgsSchema.parse({}))).toBe(
      "pulsechain",
    );
    expect(
      resolveDexScreenerChainId(
        dexScreenerChainArgsSchema.parse({ chain: "pulsechain" }),
      ),
    ).toBe("pulsechain");
    expect(
      resolveDexScreenerChainId(
        dexScreenerChainArgsSchema.parse({ chainId: "Base" }),
      ),
    ).toBe("Base");
    expect(dexScreenerChainArgsSchema.parse({ chainId: "Base" })).not.toHaveProperty(
      "chain",
    );
  });

  it("selects ethereum when chain is ethereum and chainId is omitted or ethereum", () => {
    expect(
      resolveDexScreenerChainId(
        dexScreenerChainArgsSchema.parse({ chain: "ethereum" }),
      ),
    ).toBe("ethereum");
    expect(
      resolveDexScreenerChainId(
        dexScreenerChainArgsSchema.parse({
          chain: "ethereum",
          chainId: "ETHEREUM",
        }),
      ),
    ).toBe("ethereum");
  });

  it("throws VALIDATION_ERROR when chain and chainId disagree", () => {
    const cases = [
      { chain: "pulsechain" as const, chainId: "ethereum" },
      { chain: "ethereum" as const, chainId: "pulsechain" },
      { chain: "ethereum" as const, chainId: "Base" },
    ];
    for (const raw of cases) {
      const parsed = dexScreenerChainArgsSchema.parse(raw);
      expect(() => resolveDexScreenerChainId(parsed)).toThrow(AppError);
      try {
        resolveDexScreenerChainId(parsed);
      } catch (err) {
        expect(err).toBeInstanceOf(AppError);
        expect((err as AppError).code).toBe("VALIDATION_ERROR");
      }
    }
  });

  it("tool calls use pulsechain when chain is omitted and ethereum when asked", async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        urls.push(String(input));
        return new Response(JSON.stringify({ pairs: [SAMPLE_PAIR] }), {
          status: 200,
        });
      }),
    );
    const handlers = new Map<string, (args: Record<string, unknown>) => Promise<{
      content: Array<{ text: string }>;
      isError?: boolean;
    }>>();
    resetToolRegistry();
    registerDexScreenerTools(
      {
        registerTool: (name: string, _config: unknown, cb: unknown) => {
          handlers.set(name, cb as (args: Record<string, unknown>) => Promise<{
            content: Array<{ text: string }>;
            isError?: boolean;
          }>);
        },
      } as never,
      cfg as never,
    );

    const pair = SAMPLE_PAIR.pairAddress;
    await handlers.get("dexscreener_pair")!({ pairAddress: pair });
    expect(urls.at(-1)).toContain("/latest/dex/pairs/pulsechain/");

    await handlers.get("dexscreener_pair")!({
      pairAddress: pair,
      chain: "pulsechain",
    });
    expect(urls.at(-1)).toContain("/latest/dex/pairs/pulsechain/");

    await handlers.get("dexscreener_pair")!({
      pairAddress: pair,
      chainId: "Base",
    });
    expect(urls.at(-1)).toContain("/latest/dex/pairs/base/");

    await handlers.get("dexscreener_token_pairs")!({
      tokenAddress: PLSX_ADDRESS,
      chain: "ethereum",
    });
    expect(urls.at(-1)).toContain(`/token-pairs/v1/ethereum/${PLSX_ADDRESS}`);

    await handlers.get("dexscreener_token_pairs")!({
      tokenAddress: PLSX_ADDRESS,
      chain: "ethereum",
      chainId: "Ethereum",
    });
    expect(urls.at(-1)).toContain(`/token-pairs/v1/ethereum/${PLSX_ADDRESS}`);

    const conflict = await handlers.get("dexscreener_search")!({
      query: "WETH",
      chain: "ethereum",
      chainId: "pulsechain",
    });
    expect(conflict.isError).toBe(true);
    const body = JSON.parse(conflict.content[0]!.text) as {
      ok: boolean;
      code?: string;
    };
    expect(body.ok).toBe(false);
    expect(body.code).toBe("VALIDATION_ERROR");
    expect(urls.some((url) => url.includes("/latest/dex/search"))).toBe(false);

    const described = (await import("../src/tools/define.js")).getRegisteredTools();
    expect(
      described.find((tool) => tool.name === "dexscreener_search")?.description,
    ).toMatch(/research-only/i);
    expect(
      described.find((tool) => tool.name === "dexscreener_pair")?.description,
    ).toMatch(/Omit chain/);
  });
});

describe("DexScreener boost, profile, and order reads", () => {
  const cfg = { httpTimeoutMs: 5_000 };
  const pulseBoost = {
    chainId: "pulsechain",
    tokenAddress: PLSX_ADDRESS,
    amount: 10,
    description: "pulse boost",
  };
  const ethBoost = {
    chainId: "ethereum",
    tokenAddress: HEX_ADDRESS,
    amount: 4,
    description: "eth boost",
  };

  function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  }

  it("keeps the default boosts URL and shape", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      expect(String(url)).toBe(`${DEXSCREENER_API_BASE}/token-boosts/latest/v1`);
      return jsonResponse([pulseBoost, ethBoost]);
    });
    const options = {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      skipSpacing: true,
    };
    const omitted = await getDexScreenerBoostsLatest(cfg, options);
    const latest = await getDexScreenerBoostsLatest(cfg, {
      ...options,
      ranking: "latest",
    });
    for (const result of [omitted, latest]) {
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(result.data).toEqual({ boosts: [pulseBoost] });
      expect(result.data).not.toHaveProperty("ranking");
    }
  });

  it("reads top boosts and still filters by chain", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      expect(String(url)).toBe(`${DEXSCREENER_API_BASE}/token-boosts/top/v1`);
      return jsonResponse([pulseBoost, ethBoost]);
    });
    const result = await getDexScreenerBoostsLatest(cfg, {
      ranking: "top",
      chainId: "ethereum",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      skipSpacing: true,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toEqual({ boosts: [ethBoost], ranking: "top" });
  });

  it("keeps the default profiles shape", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      expect(String(url)).toBe(
        `${DEXSCREENER_API_BASE}/token-profiles/latest/v1`,
      );
      return jsonResponse([pulseBoost, ethBoost]);
    });
    const options = {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      skipSpacing: true,
    };
    const omitted = await getDexScreenerProfilesLatest(cfg, options);
    const profiles = await getDexScreenerProfilesLatest(cfg, {
      ...options,
      feed: "profiles",
    });
    for (const result of [omitted, profiles]) {
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(result.data).toEqual({ profiles: [pulseBoost] });
      expect(result.data).not.toHaveProperty("feed");
    }
  });

  it("filters community takeovers and ads to the requested chain", async () => {
    const takeover = {
      chainId: "ethereum",
      tokenAddress: HEX_ADDRESS,
      claimDate: "2026-01-01",
      description: "takeover",
    };
    const otherTakeover = {
      chainId: "pulsechain",
      tokenAddress: PLSX_ADDRESS,
      claimDate: "2026-01-02",
    };
    const ad = {
      chainId: "ethereum",
      tokenAddress: HEX_ADDRESS,
      type: "tokenAd",
      impressions: 12,
    };
    const otherAd = {
      chainId: "solana",
      tokenAddress: "So111",
      type: "tokenAd",
    };
    const fetchImpl = vi.fn(async (url: string) => {
      const text = String(url);
      if (text.endsWith("/community-takeovers/latest/v1")) {
        return jsonResponse([otherTakeover, takeover]);
      }
      if (text.endsWith("/ads/latest/v1")) {
        return jsonResponse([otherAd, ad]);
      }
      throw new Error(`unexpected ${text}`);
    });
    const options = {
      chainId: "ethereum",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      skipSpacing: true,
    };
    const takeovers = await getDexScreenerProfilesLatest(cfg, {
      ...options,
      feed: "community_takeovers",
    });
    const ads = await getDexScreenerProfilesLatest(cfg, {
      ...options,
      feed: "ads",
    });
    expect(takeovers.ok).toBe(true);
    expect(ads.ok).toBe(true);
    if (!takeovers.ok || !ads.ok) return;
    expect(takeovers.data).toEqual({
      feed: "community_takeovers",
      takeovers: [takeover],
    });
    expect(ads.data).toEqual({ feed: "ads", ads: [ad] });
    if ("takeovers" in takeovers.data) {
      expect(takeovers.data.takeovers[0]).toEqual(takeover);
      expect(takeovers.data).not.toHaveProperty("profiles");
    }
    if ("ads" in ads.data) {
      expect(ads.data.ads[0]).toEqual(ad);
    }
  });

  it("omits orders unless includeOrders is true", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      expect(String(url)).not.toContain("/orders/");
      return jsonResponse({ pairs: [SAMPLE_PAIR] });
    });
    const result = await getDexScreenerTokens(cfg, [PLSX_ADDRESS, HEX_ADDRESS], {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      skipSpacing: true,
      includeOrders: false,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).not.toHaveProperty("orders");
    expect(Object.keys(result.data).sort()).toEqual(["pairs", "tokens"]);
    expect(result.data.pairs).toHaveLength(1);
    expect(result.data.tokens).toEqual([PLSX_ADDRESS, HEX_ADDRESS]);
  });

  it("includeOrders fetches at most 5 and records a soft failure without dropping pairs", async () => {
    const tokens = Array.from({ length: 6 }, (_, index) =>
      `0x${(index + 1).toString(16).padStart(40, "0")}`,
    );
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      const text = String(url);
      urls.push(text);
      if (text.includes("/orders/v1/")) {
        if (text.includes(tokens[1]!)) return new Response("nope", { status: 503 });
        if (text.includes(tokens[2]!)) return jsonResponse({ not: "a list" });
        return jsonResponse([
          {
            chainId: "pulsechain",
            tokenAddress: tokens[0],
            type: "tokenProfile",
            status: "approved",
            paymentTimestamp: 1_700_000_000_000,
            amount: 99,
          },
        ]);
      }
      return jsonResponse({ pairs: [SAMPLE_PAIR] });
    });
    const result = await getDexScreenerTokens(cfg, tokens, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      skipSpacing: true,
      includeOrders: true,
    });
    const orderUrls = urls.filter((url) => url.includes("/orders/v1/"));
    expect(orderUrls).toHaveLength(5);
    expect(orderUrls.some((url) => url.includes(tokens[5]!))).toBe(false);
    expect(urls.some((url) => url.includes("/tokens/v1/"))).toBe(true);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.pairs).toHaveLength(1);
    expect(result.data.tokens).toHaveLength(6);
    expect(result.data.orders).toHaveLength(5);
    const failed = result.data.orders?.find(
      (row) => row.tokenAddress === tokens[1],
    );
    expect(failed?.orders).toEqual([]);
    expect(failed?.error).toMatch(/503/);
    const bad = result.data.orders?.find((row) => row.tokenAddress === tokens[2]);
    expect(bad?.orders).toEqual([]);
    expect(bad?.error).toMatch(/not a list/);
    const kept = result.data.orders?.[0]?.orders[0];
    expect(kept).toEqual({
      chainId: "pulsechain",
      tokenAddress: tokens[0],
      type: "tokenProfile",
      status: "approved",
      paymentTimestamp: 1_700_000_000_000,
    });
    expect(kept).not.toHaveProperty("amount");
  });

  it("tool handlers keep default URLs and forward the new options", async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        urls.push(url);
        if (url.includes("/orders/")) return jsonResponse([]);
        if (url.includes("/tokens/v1/")) return jsonResponse({ pairs: [SAMPLE_PAIR] });
        return jsonResponse([pulseBoost, ethBoost]);
      }),
    );
    resetToolRegistry();
    const handlers = new Map<
      string,
      (args: Record<string, unknown>) => Promise<{
        content: Array<{ text: string }>;
        isError?: boolean;
      }>
    >();
    registerDexScreenerTools(
      {
        registerTool: (name: string, _config: unknown, cb: unknown) => {
          handlers.set(
            name,
            cb as (args: Record<string, unknown>) => Promise<{
              content: Array<{ text: string }>;
              isError?: boolean;
            }>,
          );
        },
      } as never,
      cfg as never,
    );

    const latest = await handlers.get("dexscreener_boosts_latest")!({});
    expect(urls.at(-1)).toBe(`${DEXSCREENER_API_BASE}/token-boosts/latest/v1`);
    const latestBody = JSON.parse(latest.content[0]!.text) as {
      data?: { data?: { ranking?: string; boosts?: unknown[] } };
    };
    expect(latestBody.data?.data).not.toHaveProperty("ranking");
    expect(latestBody.data?.data?.boosts).toEqual([pulseBoost]);

    await handlers.get("dexscreener_boosts_latest")!({ ranking: "top" });
    expect(urls.at(-1)).toBe(`${DEXSCREENER_API_BASE}/token-boosts/top/v1`);

    const conflict = await handlers.get("dexscreener_boosts_latest")!({
      chain: "ethereum",
      chainId: "pulsechain",
      ranking: "top",
    });
    expect(conflict.isError).toBe(true);

    const profiles = await handlers.get("dexscreener_profiles_latest")!({});
    expect(urls.at(-1)).toBe(`${DEXSCREENER_API_BASE}/token-profiles/latest/v1`);
    const profilesBody = JSON.parse(profiles.content[0]!.text) as {
      data?: { data?: { profiles?: unknown[]; feed?: string } };
    };
    expect(profilesBody.data?.data).toEqual({ profiles: [pulseBoost] });

    await handlers.get("dexscreener_profiles_latest")!({
      feed: "community_takeovers",
      chain: "ethereum",
    });
    expect(urls.at(-1)).toBe(
      `${DEXSCREENER_API_BASE}/community-takeovers/latest/v1`,
    );
    await handlers.get("dexscreener_profiles_latest")!({ feed: "ads" });
    expect(urls.at(-1)).toBe(`${DEXSCREENER_API_BASE}/ads/latest/v1`);

    await handlers.get("dexscreener_tokens")!({ tokenAddresses: [PLSX_ADDRESS] });
    expect(urls.some((url) => url.includes("/orders/"))).toBe(false);

    await handlers.get("dexscreener_tokens")!({
      tokenAddresses: [PLSX_ADDRESS],
      includeOrders: true,
    });
    expect(
      urls.some((url) => url.includes(`/orders/v1/pulsechain/${PLSX_ADDRESS}`)),
    ).toBe(true);
  });
});
