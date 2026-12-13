/**
 * Ethereum research for swap-shaped tools.
 * PulseChain handlers do not call this module. Nothing here signs or builds a transaction.
 */

import { formatEther, getAddress, type Address } from "viem";
import { ETHEREUM_CHAIN_ID } from "../../constants.js";
import {
  getDexScreenerPair,
  getDexScreenerTokenPairs,
  type DexScreenerPairSummary,
} from "../../data/dexscreener.js";
import { getAccountTxList } from "../../data/explorer.js";
import { SAME_ADDRESS_DISTINCTION } from "../../data/researchChain.js";
import type { AppConfig } from "../../types.js";
import { assertAddress } from "../../utils/safety.js";
import { ethereumExplorerRead } from "../chain/ethereumReads.js";
import {
  ETHEREUM_EXTENDED_QUOTE_ANCHORS,
  ETHEREUM_MAJOR_QUOTE_ANCHORS,
  ETHEREUM_WETH_ANCHOR,
  ethereumPairWindows,
  loadEthereumQuotePairs,
  type EthereumQuoteUniverse,
} from "./ethereumRankings.js";

const WETH_NOTE =
  "On PulseChain that same WETH address is the state-fork copy, not bridged WETH.";

const ACTIVITY_NOTE =
  "DexScreener publishes pair volume and transaction counts, not individual swaps. " +
  "swaps stays empty. A missing volume, liquidity, or transaction count stays null and is not scored as zero. " +
  "h1 and h6 volume and transaction windows are included when published. A missing window stays null. " +
  "m5 volume and transaction windows, shorter price changes, pair labels, base and quote liquidity, and boosts_active stay null when unpublished. " +
  "This is not PulseX. " +
  WETH_NOTE;

const MAJOR_ACTIVITY_NOTE =
  "DexScreener publishes pair volume and transaction counts, not individual swaps. " +
  "swaps stays empty. A missing volume, liquidity, or transaction count stays null and is not scored as zero. " +
  "h1 and h6 volume and transaction windows are included when published. A missing window stays null. " +
  "m5 volume and transaction windows, shorter price changes, pair labels, base and quote liquidity, and boosts_active stay null when unpublished. " +
  "This is not PulseX. " +
  "Pools include Ethereum WETH, USDC, USDT, or DAI. On PulseChain those same addresses are state-fork copies, not bridged e* tokens.";

const EXTENDED_ACTIVITY_NOTE =
  "DexScreener publishes pair volume and transaction counts, not individual swaps. " +
  "swaps stays empty. A missing volume, liquidity, or transaction count stays null and is not scored as zero. " +
  "h1 and h6 volume and transaction windows are included when published. A missing window stays null. " +
  "m5 volume and transaction windows, shorter price changes, pair labels, base and quote liquidity, and boosts_active stay null when unpublished. " +
  "This is not PulseX. " +
  "Pools include Ethereum WETH, USDC, USDT, DAI, WBTC, or stETH. On PulseChain those same addresses are state-fork copies, not bridged e* tokens. WBTC and stETH here are not bridged e* tokens.";

/** Public DEX routers used only to classify explorer transactions. Not a spend list. */
const ETHEREUM_ROUTERS: ReadonlyArray<{ name: string; address: Address }> = [
  {
    name: "Uniswap V2 Router02",
    address: getAddress("0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D"),
  },
  {
    name: "Uniswap V3 SwapRouter",
    address: getAddress("0xE592427A0AEce92De3Edee1F18E0157C05861564"),
  },
  {
    name: "Uniswap SwapRouter02",
    address: getAddress("0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45"),
  },
  {
    name: "Uniswap Universal Router",
    address: getAddress("0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD"),
  },
  {
    name: "Uniswap Universal Router",
    address: getAddress("0x66a9893cC07D91D95644AEDD05D03f95e1dBA8Af"),
  },
  {
    name: "SushiSwap V2 Router",
    address: getAddress("0xd9e1cE17f2641f24aE83637ab66a2cca9C378B9F"),
  },
  {
    name: "1inch Aggregation Router V5",
    address: getAddress("0x1111111254EEB25477B68fb85Ed929f73A960582"),
  },
  {
    name: "1inch Aggregation Router V6",
    address: getAddress("0x111111125421cA6dc452d289314280a0f8842A65"),
  },
  {
    name: "0x Exchange Proxy",
    address: getAddress("0xDef1C0ded9bec7F1a1670819833240f027b25EfF"),
  },
  {
    name: "Paraswap Augustus V6",
    address: getAddress("0x6A000F20005980200259B80c5102003040001068"),
  },
];

const ROUTER_BY_ADDRESS = new Map(
  ETHEREUM_ROUTERS.map((row) => [row.address.toLowerCase(), row]),
);

const EXPLORER_WINDOW = 100;

function finiteNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return undefined;
}

function side(token: DexScreenerPairSummary["baseToken"]) {
  return {
    address: token.address,
    symbol: token.symbol,
    name: token.name,
  };
}

function volumeH24(pair: DexScreenerPairSummary): number | null {
  return finiteNumber(pair.volume?.h24) ?? null;
}

function liquidityUsd(pair: DexScreenerPairSummary): number | null {
  return finiteNumber(pair.liquidity?.usd) ?? null;
}

function txnWindow(pair: DexScreenerPairSummary, key: "h1" | "h6" | "h24") {
  const window = pair.txns?.[key];
  if (!window) return null;
  const buys = finiteNumber(window.buys);
  const sells = finiteNumber(window.sells);
  if (buys === undefined && sells === undefined) return null;
  return {
    buys: buys ?? null,
    sells: sells ?? null,
  };
}

function txCountH24(pair: DexScreenerPairSummary): number | null {
  const window = txnWindow(pair, "h24");
  if (!window || window.buys === null || window.sells === null) return null;
  return window.buys + window.sells;
}

export function ethereumActivityRow(pair: DexScreenerPairSummary, nowMs: number = Date.now()) {
  const windows = ethereumPairWindows(pair, nowMs);
  return {
    pair_address: pair.pairAddress,
    dex: pair.dexId,
    url: pair.url,
    base_token: side(pair.baseToken),
    quote_token: side(pair.quoteToken),
    volume_usd_h24: volumeH24(pair),
    volume_usd_m5: windows.volume_usd_m5 ?? null,
    volume_usd_h1: windows.volume_usd_h1 ?? null,
    volume_usd_h6: windows.volume_usd_h6 ?? null,
    price_change_m5: windows.price_change_m5 ?? null,
    price_change_h1: windows.price_change_h1 ?? null,
    price_change_h6: windows.price_change_h6 ?? null,
    price_change_h24: windows.price_change_h24 ?? null,
    liquidity_usd: liquidityUsd(pair),
    liquidity_base: windows.liquidity_base ?? null,
    liquidity_quote: windows.liquidity_quote ?? null,
    labels: windows.labels ?? null,
    boosts_active: windows.boosts_active ?? null,
    txns_m5: windows.txns_m5 ?? null,
    txns_h1: windows.txns_h1 ?? null,
    txns_h6: windows.txns_h6 ?? null,
    txns_h24: txnWindow(pair, "h24"),
    tx_count_h24: txCountH24(pair),
    pair_created_at: windows.pair_created_at ?? null,
    age_days: windows.age_days ?? null,
  };
}

function aboveMinUsd(
  row: ReturnType<typeof ethereumActivityRow>,
  minUsd: number | undefined,
): boolean {
  if (minUsd === undefined) return true;
  if (row.volume_usd_h24 === null) return false;
  return row.volume_usd_h24 > minUsd;
}

function pageRows<T>(rows: T[], skip: number, first: number) {
  return {
    page: rows.slice(skip, skip + first),
    incomplete: skip + first < rows.length,
  };
}

async function loadPairs(
  config: AppConfig,
  input: { pair?: string; token?: string },
): Promise<{ pairs: DexScreenerPairSummary[]; source_error: string | null; scope: string }> {
  if (input.pair) {
    const result = await getDexScreenerPair(config, input.pair, { chainId: "ethereum" });
    if (!result.ok) {
      return { pairs: [], source_error: result.reason, scope: "pair" };
    }
    return {
      pairs: result.data.pair ? [result.data.pair] : [],
      source_error: null,
      scope: "pair",
    };
  }
  const token = input.token ?? ETHEREUM_WETH_ANCHOR;
  const result = await getDexScreenerTokenPairs(config, token, { chainId: "ethereum" });
  if (!result.ok) {
    return {
      pairs: [],
      source_error: result.reason,
      scope: input.token ? "token" : "weth_anchor",
    };
  }
  return {
    pairs: result.data.pairs,
    source_error: null,
    scope: input.token ? "token" : "weth_anchor",
  };
}

function stamp(
  sourceError: string | null,
  universe: EthereumQuoteUniverse = "weth",
  partial = false,
) {
  return {
    chain: "ethereum" as const,
    chainId: ETHEREUM_CHAIN_ID,
    researchOnly: true as const,
    signing: false as const,
    swaps: [] as const,
    source: "dexscreener" as const,
    source_error: sourceError,
    universe,
    partial,
    anchors:
      universe === "extended"
        ? ETHEREUM_EXTENDED_QUOTE_ANCHORS.map((row) => row.address)
        : universe === "major"
          ? ETHEREUM_MAJOR_QUOTE_ANCHORS.map((row) => row.address)
          : [ETHEREUM_WETH_ANCHOR],
    anchor_address: ETHEREUM_WETH_ANCHOR,
    identity_note: `${SAME_ADDRESS_DISTINCTION} ${
      universe === "extended"
        ? "On PulseChain those WETH, USDC, USDT, DAI, WBTC, and stETH addresses are state-fork copies, not bridged e* tokens."
        : universe === "major"
          ? "On PulseChain those WETH, USDC, USDT, and DAI addresses are state-fork copies, not bridged e* tokens."
          : WETH_NOTE
    }`,
  };
}

function activityNote(
  universe: EthereumQuoteUniverse,
  sourceError: string | null,
  partial: boolean,
  failure: string,
): string {
  const base =
    universe === "extended"
      ? EXTENDED_ACTIVITY_NOTE
      : universe === "major"
        ? MAJOR_ACTIVITY_NOTE
        : ACTIVITY_NOTE;
  if (partial) {
    return `${base} One or more anchor reads failed, so this list is partial and was not treated as empty.`;
  }
  if (sourceError) return `${base} ${failure}`;
  return base;
}

export async function ethereumSmartMoneyFeed(
  config: AppConfig,
  input: { minUsd?: number; first?: number; skip?: number; quotes?: unknown },
) {
  const minUsd = input.minUsd ?? 10_000;
  const first = input.first ?? 25;
  const skip = input.skip ?? 0;
  const loaded = await loadEthereumQuotePairs(config, input.quotes);
  const closed = loaded.source_error !== null && !loaded.partial;
  const ranked = closed
    ? []
    : loaded.pairs
        .map(ethereumActivityRow)
        .filter((row) => aboveMinUsd(row, minUsd))
        .sort((a, b) => {
          const volume = (b.volume_usd_h24 ?? -1) - (a.volume_usd_h24 ?? -1);
          if (volume !== 0) return volume;
          return a.pair_address.localeCompare(b.pair_address);
        });
  const paged = pageRows(ranked, skip, first);
  const method =
    loaded.universe === "extended"
      ? "DexScreener Ethereum WETH, USDC, USDT, DAI, WBTC, and stETH pools by 24h volume"
      : loaded.universe === "major"
        ? "DexScreener Ethereum WETH, USDC, USDT, and DAI pools by 24h volume"
        : "DexScreener Ethereum WETH pools by 24h volume";
  return {
    ...stamp(loaded.source_error, loaded.universe, loaded.partial),
    minUsd,
    count: closed ? 0 : paged.page.length,
    pools: closed ? [] : paged.page,
    incomplete: closed ? false : paged.incomplete,
    thresholds: {
      defaultMinUsd: 10_000,
      appliedMinUsd: minUsd,
      definition:
        "High-signal here means DexScreener h24 volume strictly greater than minUsd. It is not a labeled whale database.",
    },
    method,
    confidence: "low" as const,
    note: activityNote(
      loaded.universe,
      loaded.source_error,
      loaded.partial,
      "The DexScreener read failed, so no pool was scored as quiet.",
    ),
  };
}

export async function ethereumRecentActivity(
  config: AppConfig,
  input: {
    pair?: string;
    token?: string;
    minUsd?: number;
    first?: number;
    skip?: number;
    quotes?: unknown;
  },
) {
  const first = input.first ?? 20;
  const skip = input.skip ?? 0;
  if (!input.pair && !input.token) {
    const loaded = await loadEthereumQuotePairs(config, input.quotes);
    const closed = loaded.source_error !== null && !loaded.partial;
    const ranked = closed
      ? []
      : loaded.pairs
          .map(ethereumActivityRow)
          .filter((row) => aboveMinUsd(row, input.minUsd))
          .sort((a, b) => {
            const tx = (b.tx_count_h24 ?? -1) - (a.tx_count_h24 ?? -1);
            if (tx !== 0) return tx;
            const volume = (b.volume_usd_h24 ?? -1) - (a.volume_usd_h24 ?? -1);
            if (volume !== 0) return volume;
            return a.pair_address.localeCompare(b.pair_address);
          });
    const paged = pageRows(ranked, skip, first);
    return {
      ...stamp(loaded.source_error, loaded.universe, loaded.partial),
      count: 0,
      activity: closed ? [] : paged.page,
      activity_count: closed ? 0 : paged.page.length,
      filter: {
        pair: null,
        token: null,
        minUsd: input.minUsd ?? null,
        scope:
          loaded.universe === "extended"
            ? "extended_quotes"
            : loaded.universe === "major"
              ? "major_quotes"
              : "weth_anchor",
      },
      incomplete: closed ? false : paged.incomplete,
      method: "DexScreener Ethereum pair activity. Individual swaps are not in this source.",
      note: activityNote(
        loaded.universe,
        loaded.source_error,
        loaded.partial,
        "The DexScreener read failed, so activity was not scored as zero.",
      ),
    };
  }
  const loaded = await loadPairs(config, { pair: input.pair, token: input.token });
  const ranked = loaded.pairs
    .map(ethereumActivityRow)
    .filter((row) => aboveMinUsd(row, input.minUsd))
    .sort((a, b) => {
      const tx = (b.tx_count_h24 ?? -1) - (a.tx_count_h24 ?? -1);
      if (tx !== 0) return tx;
      const volume = (b.volume_usd_h24 ?? -1) - (a.volume_usd_h24 ?? -1);
      if (volume !== 0) return volume;
      return a.pair_address.localeCompare(b.pair_address);
    });
  const paged = pageRows(ranked, skip, first);
  return {
    ...stamp(loaded.source_error),
    count: 0,
    activity: loaded.source_error ? [] : paged.page,
    activity_count: loaded.source_error ? 0 : paged.page.length,
    filter: {
      pair: input.pair ?? null,
      token: input.token ?? null,
      minUsd: input.minUsd ?? null,
      scope: loaded.scope,
    },
    incomplete: loaded.source_error ? false : paged.incomplete,
    method: "DexScreener Ethereum pair activity. Individual swaps are not in this source.",
    note: loaded.source_error
      ? `${ACTIVITY_NOTE} The DexScreener read failed, so activity was not scored as zero.`
      : ACTIVITY_NOTE,
  };
}

type ExplorerTx = {
  hash?: string;
  from?: string;
  to?: string;
  value?: string;
  timeStamp?: string;
  isError?: string;
  input?: string;
};

function asTxs(raw: unknown): ExplorerTx[] {
  return Array.isArray(raw) ? (raw as ExplorerTx[]) : [];
}

function selectorOf(input: string | undefined): string | null {
  if (!input || !/^0x[a-fA-F0-9]{8,}$/.test(input)) return null;
  return input.slice(0, 10).toLowerCase();
}

export async function ethereumWalletRouterTxs(
  config: AppConfig,
  input: { address: string; first?: number; skip?: number },
) {
  const address = assertAddress(input.address);
  const first = input.first ?? 25;
  const skip = input.skip ?? 0;
  const base = {
    chain: "ethereum" as const,
    chainId: ETHEREUM_CHAIN_ID,
    researchOnly: true as const,
    signing: false as const,
    address,
    routers: ETHEREUM_ROUTERS.map((row) => ({ name: row.name, address: row.address })),
    method:
      "Ethereum explorer txlist filtered to known Uniswap, SushiSwap, 1inch, 0x, and Paraswap router addresses. Not PulseX and not USD notional.",
    confidence: "low" as const,
    identity_note: SAME_ADDRESS_DISTINCTION,
  };
  if (skip >= EXPLORER_WINDOW) {
    return {
      ...base,
      count: 0,
      swaps: [],
      incomplete: true,
      coverage: { scanned: 0, matched: 0, skip, first, windowCap: EXPLORER_WINDOW },
      source_error: null,
      note:
        "The public explorer window is 100 transactions. A deeper skip is not filled in, and that is not zero router activity.",
    };
  }
  const window = Math.min(EXPLORER_WINDOW, skip + first);
  let raw: unknown;
  try {
    raw = await getAccountTxList(
      config,
      address,
      1,
      window,
      "desc",
      ethereumExplorerRead(config),
    );
  } catch (err) {
    return {
      ...base,
      count: 0,
      swaps: [],
      incomplete: false,
      coverage: { scanned: 0, matched: 0, skip, first, windowCap: EXPLORER_WINDOW },
      source_error: err instanceof Error ? err.message : "explorer txlist failed",
      note:
        "The Ethereum explorer read failed, so router activity was not scored as zero. Other venues are not included.",
    };
  }
  const scanned = asTxs(raw);
  const matched = scanned.flatMap((tx) => {
    const to = tx.to ?? "";
    const router = ROUTER_BY_ADDRESS.get(to.toLowerCase());
    if (!router) return [];
    const valueWei = /^\d+$/.test(tx.value ?? "") ? tx.value! : null;
    const timestamp = finiteNumber(tx.timeStamp) ?? null;
    return [
      {
        hash: tx.hash ?? null,
        from: tx.from ?? null,
        to: router.address,
        router: router.name,
        valueWei,
        valueEth: valueWei ? formatEther(BigInt(valueWei)) : null,
        timestamp,
        failed: tx.isError === "1",
        selector: selectorOf(tx.input),
      },
    ];
  });
  const page = matched.slice(skip, skip + first);
  const incomplete = scanned.length >= window;
  return {
    ...base,
    count: page.length,
    swaps: page,
    incomplete,
    coverage: {
      scanned: scanned.length,
      matched: matched.length,
      skip,
      first,
      windowCap: EXPLORER_WINDOW,
    },
    source_error: null,
    note:
      "Transactions whose to is a known Uniswap, SushiSwap, 1inch, 0x, or Paraswap router. A router call is not proof of a filled swap. " +
      "Failed transactions stay in the list. Other venues are omitted and are not treated as zero activity. " +
      "valueEth is the native value, not a USD notional. Not PulseX.",
  };
}
