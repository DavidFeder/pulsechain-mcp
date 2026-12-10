/**
 * Ethereum mainnet token identity for research reads.
 * PulseChain `tokenLabelFields` is not modified. These notes are attached
 * only to `chain=ethereum` results.
 */

import { AppError } from "../utils/errors.js";
import { assertAddress } from "../utils/safety.js";
import {
  BRIDGED_DAI_ADDRESS,
  BRIDGED_WETH_ADDRESS,
  EHEX_ADDRESS,
  EWBTC_ADDRESS,
  FORK_DAI_ADDRESS,
  FORK_USDT_ADDRESS,
  FORK_WETH_ADDRESS,
  HEX_ADDRESS,
  PWBTC_ADDRESS,
  USDC_FROM_ETH_ADDRESS,
  USDT_FROM_ETH_ADDRESS,
  getTokenIdentityLabel,
} from "../constants.js";

export type ResearchChain = "pulsechain" | "ethereum";

/** Canonical Ethereum USDC. Not the PulseChain bridged eUSDC address. */
export const ETHEREUM_USDC_ADDRESS =
  "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" as const;

export const ETHEREUM_RESEARCH_NOTE =
  "Research-only. This server does not sign, prepare, quote, or send transactions on Ethereum. Wallet tools stay PulseChain-only.";

export const ETHEREUM_STANDARD_NOTE =
  "ERC-20 on Ethereum mainnet (chain 1). The same address on PulseChain can be a state-fork PRC-20 with different economics. e* = bridged from Ethereum onto a different PulseChain address (legitimate). p* = PulseChain state-fork copy (typically useless), except pHEX, which is the preferred HEX on PulseChain.";

interface SameAddressPair {
  asset: string;
  ethereumSymbol: string;
  ethereumAddress: `0x${string}`;
  decimals: number;
  stateForkLabel: string;
  bridgedAddress?: `0x${string}`;
  bridgedLabel?: string;
  guidance: string;
}

const PAIRS: readonly SameAddressPair[] = [
  {
    asset: "DAI",
    ethereumSymbol: "DAI",
    ethereumAddress: FORK_DAI_ADDRESS,
    decimals: 18,
    stateForkLabel: "pDAI",
    bridgedAddress: BRIDGED_DAI_ADDRESS,
    bridgedLabel: "bridged DAI",
    guidance:
      "Ethereum DAI is this address. On PulseChain the same address is pDAI (state-fork, not $1). Symbol DAI on PulseChain means bridged DAI. p* = state-fork copy (typically useless). e* = bridged from Ethereum.",
  },
  {
    asset: "HEX",
    ethereumSymbol: "HEX",
    ethereumAddress: HEX_ADDRESS,
    decimals: 8,
    stateForkLabel: "pHEX",
    bridgedAddress: EHEX_ADDRESS,
    bridgedLabel: "eHEX",
    guidance:
      "Ethereum HEX is this address. On PulseChain the same address is pHEX, the preferred HEX (state-fork exception, not typically useless). Bridged eHEX is a different address. e* = bridged from Ethereum.",
  },
  {
    asset: "USDT",
    ethereumSymbol: "USDT",
    ethereumAddress: FORK_USDT_ADDRESS,
    decimals: 6,
    stateForkLabel: "forked USDT",
    bridgedAddress: USDT_FROM_ETH_ADDRESS,
    bridgedLabel: "eUSDT",
    guidance:
      "Ethereum USDT is this address. On PulseChain the same address is the state-fork copy, not the dollar stable. Symbol USDT on PulseChain means bridged eUSDT. e* = bridged. p* = state-fork (typically useless).",
  },
  {
    asset: "USDC",
    ethereumSymbol: "USDC",
    ethereumAddress: ETHEREUM_USDC_ADDRESS,
    decimals: 6,
    stateForkLabel: "state-fork USDC (same address)",
    bridgedAddress: USDC_FROM_ETH_ADDRESS,
    bridgedLabel: "eUSDC",
    guidance:
      "Ethereum USDC is this address. On PulseChain, symbol USDC means bridged eUSDC at a different address. The same address on PulseChain is a state-fork copy, not eUSDC. e* = bridged from Ethereum.",
  },
  {
    asset: "WETH",
    ethereumSymbol: "WETH",
    ethereumAddress: FORK_WETH_ADDRESS,
    decimals: 18,
    stateForkLabel: "forked WETH",
    bridgedAddress: BRIDGED_WETH_ADDRESS,
    bridgedLabel: "bridged WETH",
    guidance:
      "Ethereum WETH is this address. On PulseChain the same address is the state-fork copy. Symbol WETH on PulseChain means the bridged WETH at a different address.",
  },
  {
    asset: "WBTC",
    ethereumSymbol: "WBTC",
    ethereumAddress: PWBTC_ADDRESS,
    decimals: 8,
    stateForkLabel: "pWBTC",
    bridgedAddress: EWBTC_ADDRESS,
    bridgedLabel: "eWBTC",
    guidance:
      "Ethereum WBTC is this address. On PulseChain the same address is pWBTC (state-fork, typically useless). Symbol WBTC on PulseChain means bridged eWBTC. e* = bridged. p* = state-fork.",
  },
];

const PAIR_BY_ADDRESS = new Map(
  PAIRS.map((pair) => [pair.ethereumAddress.toLowerCase(), pair]),
);

const PAIR_BY_SYMBOL = new Map(
  PAIRS.map((pair) => [pair.ethereumSymbol, pair]),
);

/** PulseChain catalog symbols that must not silently resolve on Ethereum. */
const PULSECHAIN_ONLY_SYMBOLS = new Set([
  "WPLS",
  "PLSX",
  "INC",
  "PLS",
  "EHEX",
  "PHEX",
  "PDAI",
  "FORK_DAI",
  "FORKED_DAI",
  "P_DAI",
  "EUSDC",
  "EUSDT",
  "EWBTC",
  "PWBTC",
  "FORK_WBTC",
  "FORKED_WBTC",
  "USDL",
  "LOAN",
  "FWETH",
  "FORK_WETH",
  "FORKED_WETH",
  "FUSDT",
  "FORK_USDT",
  "FORKED_USDT",
  "BRIDGED_HEX",
  "BRIDGED_USDC",
  "BRIDGED_USDT",
  "BRIDGED_WBTC",
]);

export function parseResearchChain(value: unknown): ResearchChain {
  if (value === undefined || value === "pulsechain") return "pulsechain";
  if (value === "ethereum") return "ethereum";
  throw new AppError(
    'chain must be "pulsechain" or "ethereum".',
    "VALIDATION_ERROR",
  );
}

export function ethereumPairByAddress(
  address: string,
): SameAddressPair | undefined {
  return PAIR_BY_ADDRESS.get(address.trim().toLowerCase());
}

export const ETHEREUM_EP_GUIDANCE =
  "e* = bridged from Ethereum onto a different PulseChain address (legitimate). p* = PulseChain state-fork copy (typically useless), except pHEX, which is the preferred HEX on PulseChain.";

export const SAME_ADDRESS_DISTINCTION =
  "The same 0x is not the same asset on PulseChain and Ethereum. The state-fork copy shares the Ethereum address. The bridged e* asset uses a different PulseChain address. pHEX is the only preferred state-fork exception.";

export type CrossChainClassification =
  | "ethereum_original_and_pulsechain_state_fork"
  | "pulsechain_bridged"
  | "pulsechain_state_fork"
  | "pulsechain_native"
  | "ambiguous"
  | "unknown";

/** Ethereum originals used when get_portfolio omits a token list on chain=ethereum. */
export function ethereumPortfolioDefaults(): Array<{
  address: `0x${string}`;
  symbol: string;
  decimals: number;
}> {
  return PAIRS.map((pair) => ({
    address: pair.ethereumAddress,
    symbol: pair.ethereumSymbol,
    decimals: pair.decimals,
  }));
}

/**
 * Same-address notes for one 0x. No RPC: works when only one chain, or neither,
 * is configured. PulseChain `tokenLabelFields` output is not used as this payload.
 */
export function compareResearchAddress(address: string): Record<string, unknown> {
  const addr = assertAddress(address);
  const asOriginal = ethereumPairByAddress(addr);
  const asBridged = PAIRS.find(
    (pair) => pair.bridgedAddress?.toLowerCase() === addr.toLowerCase(),
  );
  const pair = asOriginal ?? asBridged;
  const label = getTokenIdentityLabel(addr);
  const viewingBridged = Boolean(asBridged && !asOriginal);

  let stateFork: Record<string, unknown>;
  if (pair) {
    stateFork = {
      address: pair.ethereumAddress,
      label: pair.stateForkLabel,
      sameAddressAsEthereumOriginal: true,
      note: "The PulseChain state-fork copy is this Ethereum address with different economics.",
    };
  } else if (label?.origin === "pulsechain") {
    stateFork = {
      address: addr,
      label: label.displaySymbol,
      sameAddressAsEthereumOriginal: false,
      note: `${label.displaySymbol} is PulseChain-native. It is not an Ethereum original and not a state-fork copy.`,
    };
  } else if (label?.origin === "state_fork") {
    stateFork = {
      address: addr,
      label: label.displaySymbol,
      sameAddressAsEthereumOriginal: true,
      note: `${label.displaySymbol} is the PulseChain name for the state-fork copy of this address.`,
    };
  } else {
    stateFork = {
      address: addr,
      label: "unknown",
      sameAddressAsEthereumOriginal: false,
      note: "No curated state-fork label. The same 0x on PulseChain may still be a fork copy if the contract existed at the fork.",
    };
  }

  const bridged = pair?.bridgedAddress
    ? {
        address: pair.bridgedAddress,
        label: pair.bridgedLabel,
        note: viewingBridged
          ? "This address is the PulseChain bridged contract, not the Ethereum original."
          : "Bridged e* (or the bridged stable) lives at a different PulseChain address.",
      }
    : label?.origin === "bridged"
      ? {
          address: addr,
          label: label.displaySymbol,
          note: "This address is a PulseChain bridge contract. The Ethereum original, if any, is a different deployment.",
        }
      : null;

  const phex = pair?.asset === "HEX" || label?.isPhex === true;

  const classification: CrossChainClassification = asOriginal
    ? "ethereum_original_and_pulsechain_state_fork"
    : viewingBridged || label?.origin === "bridged"
      ? "pulsechain_bridged"
      : label?.origin === "state_fork"
        ? "pulsechain_state_fork"
        : label?.origin === "pulsechain"
          ? "pulsechain_native"
          : "unknown";

  return {
    address: addr,
    mode: "cross_chain_identity",
    classification,
    rpcUsed: false,
    researchOnly: true,
    signing: false,
    worksWithoutRpc: true,
    asset_distinction: SAME_ADDRESS_DISTINCTION,
    counterparts: {
      ethereum_original: pair ? pair.ethereumAddress : null,
      pulsechain_state_fork: pair
        ? pair.ethereumAddress
        : label?.origin === "state_fork"
          ? addr
          : null,
      pulsechain_bridged:
        pair?.bridgedAddress ?? (label?.origin === "bridged" ? addr : null),
    },
    pulsechain_state_fork: stateFork,
    pulsechain_bridged: bridged,
    ethereum_original: pair
      ? {
          address: pair.ethereumAddress,
          symbol: pair.ethereumSymbol,
          asset: pair.asset,
        }
      : null,
    phex_exception: phex,
    phex_note: phex
      ? "pHEX is the preferred HEX on PulseChain (the state-fork exception). Bridged eHEX is a different address and is not the preferred HEX."
      : "p* state-fork copies are typically useless. pHEX is the only preferred exception, and it is not this address.",
    guidance: pair?.guidance ?? label?.identityNote ?? ETHEREUM_STANDARD_NOTE,
    ep_guidance: ETHEREUM_EP_GUIDANCE,
    standard_note: ETHEREUM_STANDARD_NOTE,
    note: ETHEREUM_RESEARCH_NOTE,
  };
}

/**
 * Resolve an Ethereum token argument.
 * Addresses pass through. DAI, HEX, USDC, USDT, WETH, and WBTC are the
 * Ethereum originals. PulseChain e* / p* names are rejected.
 */
export function resolveEthereumToken(token: string): {
  address: `0x${string}`;
  resolvedFrom: "address" | "symbol";
  symbol?: string;
  decimalsHint?: number;
} {
  const trimmed = token.trim();
  if (/^0x[a-fA-F0-9]{40}$/.test(trimmed)) {
    const address = assertAddress(trimmed);
    const pair = ethereumPairByAddress(address);
    return {
      address,
      resolvedFrom: "address",
      symbol: pair?.ethereumSymbol,
      decimalsHint: pair?.decimals,
    };
  }
  const key = trimmed.toUpperCase();
  if (key === "ETH" || key === "NATIVE") {
    throw new AppError(
      "Native ETH uses get_balance with chain=ethereum. Do not pass ETH as an ERC-20.",
      "VALIDATION_ERROR",
    );
  }
  if (PULSECHAIN_ONLY_SYMBOLS.has(key)) {
    throw new AppError(
      `Symbol ${key} is a PulseChain catalog name, not an Ethereum mainnet token. ` +
        "Pass the Ethereum 0x address, or omit chain so the read stays on PulseChain. " +
        "On Ethereum, DAI, HEX, USDC, USDT, WETH, and WBTC resolve to the original contracts. " +
        "e* means bridged onto PulseChain. p* means the PulseChain state-fork copy (pHEX is the preferred HEX exception).",
      "VALIDATION_ERROR",
    );
  }
  const pair = PAIR_BY_SYMBOL.get(key);
  if (!pair) {
    throw new AppError(
      `Unknown Ethereum token "${token}". Pass a 0x address. ` +
        "Symbols resolve only for DAI, HEX, USDC, USDT, WETH, and WBTC (Ethereum originals).",
      "VALIDATION_ERROR",
    );
  }
  return {
    address: pair.ethereumAddress,
    resolvedFrom: "symbol",
    symbol: pair.ethereumSymbol,
    decimalsHint: pair.decimals,
  };
}

/**
 * Same-address comparison for an Ethereum read.
 * Not used on the PulseChain path, so default tool JSON stays the same.
 */
export function ethereumSameAddressFields(
  address: string,
): Record<string, unknown> {
  const pair = ethereumPairByAddress(address);
  const base: Record<string, unknown> = {
    chain: "ethereum",
    chainId: 1,
    standard_note: ETHEREUM_STANDARD_NOTE,
    researchOnly: true,
    signing: false,
  };
  if (pair) {
    base.same_address_comparison = {
      viewed_on: "ethereum",
      classification: "ethereum_original_and_pulsechain_state_fork",
      asset: pair.asset,
      ethereum_original: pair.ethereumAddress,
      ethereum_symbol: pair.ethereumSymbol,
      pulsechain_state_fork: pair.ethereumAddress,
      pulsechain_state_fork_label: pair.stateForkLabel,
      pulsechain_bridged: pair.bridgedAddress,
      pulsechain_bridged_label: pair.bridgedLabel,
      asset_distinction: SAME_ADDRESS_DISTINCTION,
      guidance: pair.guidance,
    };
    return base;
  }

  const label = getTokenIdentityLabel(address);
  if (label?.origin === "bridged") {
    base.same_address_comparison = {
      viewed_on: "ethereum",
      classification: "pulsechain_bridged",
      asset_distinction: SAME_ADDRESS_DISTINCTION,
      pulsechain_display_symbol: label.displaySymbol,
      pulsechain_origin: "bridged",
      note:
        `${label.displaySymbol} at this address is the PulseChain bridge contract, not the Ethereum original. ` +
        "e* = bridged from Ethereum onto a new PulseChain address. Reading this address on Ethereum is a different deployment, if any.",
    };
    return base;
  }
  if (label?.origin === "pulsechain") {
    base.same_address_comparison = {
      viewed_on: "ethereum",
      classification: "pulsechain_native",
      asset_distinction: SAME_ADDRESS_DISTINCTION,
      pulsechain_display_symbol: label.displaySymbol,
      pulsechain_origin: "pulsechain",
      note: `${label.displaySymbol} is PulseChain-native. It is not an Ethereum original. e* / p* names do not apply to it.`,
    };
    return base;
  }
  if (label?.origin === "state_fork") {
    base.same_address_comparison = {
      viewed_on: "ethereum",
      classification: "pulsechain_state_fork",
      asset_distinction: SAME_ADDRESS_DISTINCTION,
      pulsechain_display_symbol: label.displaySymbol,
      pulsechain_origin: "state_fork",
      note:
        `${label.displaySymbol} is the PulseChain name for the state-fork copy of this address. ` +
        "p* = state-fork (typically useless), except pHEX. The bridged e* asset on PulseChain is a different address.",
    };
    return base;
  }
  base.same_address_comparison = {
    viewed_on: "ethereum",
    classification: "unknown",
    asset_distinction: SAME_ADDRESS_DISTINCTION,
    note:
      "No curated pair for this address. The same 0x on PulseChain may be a state-fork PRC-20 with different economics. " +
      "Bridged assets (e*) use different addresses. p* is the state-fork copy and is typically useless, except pHEX.",
  };
  return base;
}
