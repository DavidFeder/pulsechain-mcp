import { z } from "zod";

/**
 * Optional chain selector for research reads.
 * Omitted or "pulsechain" keeps the existing PulseChain call.
 * "ethereum" is mainnet research only: no signing, quotes, or wallet actions.
 */
export const researchChainField = z
  .enum(["pulsechain", "ethereum"])
  .optional()
  .default("pulsechain")
  .describe(
    "Chain to read. pulsechain (default, chain 369) is unchanged. ethereum is research-only Ethereum mainnet (chain 1): no signing, quotes, or wallet actions. Public Ethereum RPC and explorer defaults apply when ETHEREUM_* is unset.",
  );
