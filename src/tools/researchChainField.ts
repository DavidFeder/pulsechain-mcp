import { z } from "zod";
import { parseResearchChain } from "../data/researchChain.js";
import { AppError } from "../utils/errors.js";

/**
 * Optional chain selector for research reads.
 * Omitted or "pulsechain" keeps the existing PulseChain call.
 * "ethereum" is mainnet research only: no signing, swap quotes, or wallet actions.
 */
export const researchChainField = z
  .enum(["pulsechain", "ethereum"])
  .optional()
  .default("pulsechain")
  .describe(
    "Chain to read. pulsechain (default, chain 369) is unchanged. ethereum is research-only Ethereum mainnet (chain 1): no signing, quotes, or wallet actions. Public Ethereum RPC and explorer defaults apply when ETHEREUM_* is unset.",
  );

/**
 * DexScreener quote-asset set for chain=ethereum rankings and activity.
 * Omit or "weth" keeps the WETH-only read. "major" also includes USDC, USDT, and DAI.
 * "extended" adds WBTC to that set. This is not a swap quote.
 */
export const ethereumQuotesField = z
  .enum(["weth", "major", "extended"])
  .optional()
  .describe(
    'Ethereum DexScreener quote set. Omit or "weth" keeps WETH pools. "major" also includes USDC, USDT, and DAI. "extended" adds WBTC. Rejected unless chain is ethereum. Not a swap quote and not a transaction.',
  );

/** PulseChain calls do not accept the Ethereum quote-set argument. */
export function rejectQuotesOnPulseChain(chain: unknown, quotes: unknown): void {
  if (quotes !== undefined && parseResearchChain(chain) !== "ethereum") {
    throw new AppError(
      'quotes is only valid with chain="ethereum". Omit quotes for the PulseChain call.',
      "VALIDATION_ERROR",
    );
  }
}
