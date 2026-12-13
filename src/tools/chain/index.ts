/**
 * Interactive / chain tools for PulseChain MCP.
 * Uses viem + BlockScout explorer only (no openpulsechain dependency).
 */

import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import {
  chainIdForConfig,
  estimateGas,
  ethCall,
  getBlock,
  getBlockNumber,
  getGasPrice,
  getNativeBalance,
  getTransaction,
  getTransactionReceipt,
} from "../../data/rpc.js";
import { tokenLabelFields } from "../../constants.js";
import { bridgedTokenLookup, omnibridgeInfo } from "../../data/omnibridge.js";
import { parseResearchChain } from "../../data/researchChain.js";
import { researchChainField } from "../researchChainField.js";
import {
  ethEstimateGas,
  ethGetBalance,
  ethGetBlock,
  ethGetGasInfo,
  ethGetPortfolio,
  ethGetTokenAllowance,
  ethGetTokenBalance,
  ethGetTokenTransfers,
  ethGetTransaction,
  ethGetTransactionHistory,
  ethMulticall,
  ethReadContract,
} from "./ethereumReads.js";
import {
  batchErc20Balances,
  getErc20Metadata,
  knownCoreToken,
  readErc20Allowance,
} from "../../data/multicall.js";
import {
  getAccountTokenTransfers,
  getAccountTxList,
  getLogs,
  explorerLogsWindow,
  EXPLORER_LOGS_NOT_FULL_HISTORY,
  getTokenInfo,
  getTokenInfoV2,
} from "../../data/explorer.js";
import type { AppConfig } from "../../types.js";
import { ok } from "../../utils/result.js";
import { AppError, ExplorerError } from "../../utils/errors.js";
import { registerTool } from "../define.js";
import {
  PREPARE_SWAP_WARNINGS,
  PREPARE_UNSIGNED_WARNING,
  opEstimateGas,
  opGetBalance,
  opGetBlock,
  opGetGasPrice,
  opGetPortfolio,
  opGetTokenBalance,
  opGetTransaction,
  opGetTokenTransfers,
  opGetTransactionHistory,
  opPrepareSwap,
  opPrepareTransaction,
  opPulsexQuote,
  opReadContract,
  resolveTokenAddress,
} from "./operations.js";

const addressSchema = z
  .string()
  .regex(/^0x[a-fA-F0-9]{40}$/)
  .describe("0x-prefixed address");

const txHashSchema = z
  .string()
  .regex(/^0x[a-fA-F0-9]{64}$/)
  .describe("Transaction hash");

const tokenRefSchema = z
  .string()
  .min(1)
  .describe(
    "Token address (0x…) or core symbol (WPLS, HEX, PLSX, INC, DAI, USDC, USDT). " +
    "DAI = bridged real stable only; use PDAI/FORK_DAI or address 0x6B17… for forked pDAI (not $1). " +
    "Use 'PLS'/'native' for native PLS (maps to WPLS in paths).",
  );

/**
 * Register interactive chain tools + legacy pulsechain_* scaffold tools.
 */
export function registerChainTools(
  server: McpServer,
  config: AppConfig,
): void {
  // -------------------------------------------------------------------------
  // Interactive tools (canonical names)
  // -------------------------------------------------------------------------

  registerTool(server, config, {
    name: "get_balance",
    description:
      "Get native PLS balance for an address on PulseChain (wei + formatted). " +
      "Optional chain=ethereum reads native ETH on Ethereum mainnet (research-only, no signing).",
    category: "chain",
    inputSchema: {
      address: addressSchema,
      chain: researchChainField,
    },
    handler: async (args, cfg) => {
      if (parseResearchChain(args.chain) === "ethereum") {
        return ok(await ethGetBalance(cfg, args.address as string));
      }
      return ok(await opGetBalance(cfg, args.address as string));
    },
  });

  registerTool(server, config, {
    name: "get_token_balance",
    description:
      "Get a single ERC-20 token balance plus on-chain metadata (name, symbol, decimals). " +
      "Optional chain=ethereum reads that token on Ethereum mainnet (research-only). " +
      "PulseChain symbol rules stay in effect unless chain is ethereum.",
    category: "chain",
    inputSchema: {
      address: addressSchema.describe("Owner wallet address"),
      token: tokenRefSchema,
      chain: researchChainField,
    },
    handler: async (args, cfg) => {
      if (parseResearchChain(args.chain) === "ethereum") {
        return ok(
          await ethGetTokenBalance(
            cfg,
            args.address as string,
            args.token as string,
          ),
        );
      }
      return ok(
        await opGetTokenBalance(
          cfg,
          args.address as string,
          args.token as string,
        ),
      );
    },
  });

  registerTool(server, config, {
    name: "get_portfolio",
    description:
      "Multi-token balances for an address via multicall. Defaults to core PulseChain tokens " +
      "(WPLS, HEX, PLSX, INC, bridged DAI, USDC, USDT) plus native PLS. " +
      "Symbol DAI is bridged stable only; forked pDAI is labeled when its address appears. " +
      "Optional chain=ethereum reads native ETH plus Ethereum originals (DAI, HEX, USDC, USDT, WETH, WBTC) through Multicall3. Research-only, no signing. Omitted chain stays the PulseChain portfolio.",
    category: "chain",
    inputSchema: {
      address: addressSchema,
      tokens: z
        .array(tokenRefSchema)
        .max(50)
        .optional()
        .describe(
          "Optional token list. PulseChain defaults are core tokens. chain=ethereum defaults are the Ethereum originals (DAI, HEX, USDC, USDT, WETH, WBTC).",
        ),
      includeNative: z
        .boolean()
        .optional()
        .default(true)
        .describe("Include native PLS, or native ETH when chain=ethereum (default true)"),
      chain: researchChainField,
    },
    handler: async (args, cfg) => {
      const tokens = args.tokens as string[] | undefined;
      const includeNative = args.includeNative !== false;
      if (parseResearchChain(args.chain) === "ethereum") {
        return ok(
          await ethGetPortfolio(cfg, args.address as string, tokens, includeNative),
        );
      }
      return ok(
        await opGetPortfolio(cfg, args.address as string, tokens, includeNative),
      );
    },
  });

  registerTool(server, config, {
    name: "get_transaction",
    description:
      "Fetch a transaction by hash from RPC, including receipt and status when available. " +
      "Optional chain=ethereum returns the Ethereum tx plus a receipt summary (research-only, no signing).",
    category: "chain",
    inputSchema: {
      hash: txHashSchema,
      chain: researchChainField,
    },
    handler: async (args, cfg) => {
      if (parseResearchChain(args.chain) === "ethereum") {
        return ok(await ethGetTransaction(cfg, args.hash as string));
      }
      return ok(await opGetTransaction(cfg, args.hash as string));
    },
  });

  registerTool(server, config, {
    name: "get_transaction_history",
    description:
      "Recent native transactions for an address via BlockScout explorer API. " +
      "For ERC-20 token transfers use get_token_transfers (not this tool). " +
      "Optional chain=ethereum uses ETHEREUM_EXPLORER_API (research-only, no signing).",
    category: "chain",
    inputSchema: {
      address: addressSchema,
      page: z.number().int().min(1).optional().default(1),
      offset: z.number().int().min(1).max(100).optional().default(20),
      chain: researchChainField,
    },
    handler: async (args, cfg) => {
      const page = (args.page as number) ?? 1;
      const offset = (args.offset as number) ?? 20;
      if (parseResearchChain(args.chain) === "ethereum") {
        return ok(
          await ethGetTransactionHistory(
            cfg,
            args.address as string,
            page,
            offset,
          ),
        );
      }
      return ok(
        await opGetTransactionHistory(
          cfg,
          args.address as string,
          page,
          offset,
        ),
      );
    },
  });

  registerTool(server, config, {
    name: "get_token_transfers",
    description:
      "Recent ERC-20 token transfers for an address via BlockScout explorer tokentx. " +
      "Optional contractAddress filters to one token. Native txs: get_transaction_history. " +
      "Optional chain=ethereum uses the Ethereum explorer (research-only, no signing).",
    category: "chain",
    inputSchema: {
      address: addressSchema,
      contractAddress: addressSchema
        .optional()
        .describe("Optional token contract to filter transfers"),
      page: z.number().int().min(1).optional().default(1),
      offset: z.number().int().min(1).max(100).optional().default(20),
      chain: researchChainField,
    },
    handler: async (args, cfg) => {
      const transferOptions = {
        contractAddress: args.contractAddress as string | undefined,
        page: (args.page as number) ?? 1,
        offset: (args.offset as number) ?? 20,
      };
      if (parseResearchChain(args.chain) === "ethereum") {
        return ok(
          await ethGetTokenTransfers(
            cfg,
            args.address as string,
            transferOptions,
          ),
        );
      }
      return ok(
        await opGetTokenTransfers(cfg, args.address as string, transferOptions),
      );
    },
  });

  registerTool(server, config, {
    name: "get_gas_price",
    description:
      "Current gas price and EIP-1559 fee data (maxFeePerGas / maxPriorityFeePerGas when available). " +
      "Optional chain=ethereum adds base fee, priority fee, and eth_feeHistory for 1–10 blocks (default 4). Research-only, no signing. feeHistoryBlocks is ignored on PulseChain.",
    category: "chain",
    inputSchema: {
      chain: researchChainField,
      feeHistoryBlocks: z
        .number()
        .int()
        .min(1)
        .max(10)
        .optional()
        .describe(
          "Ethereum only. eth_feeHistory block count (1–10, default 4). Ignored on PulseChain.",
        ),
    },
    handler: async (args, cfg) => {
      if (parseResearchChain(args.chain) === "ethereum") {
        return ok(
          await ethGetGasInfo(cfg, args.feeHistoryBlocks as number | undefined),
        );
      }
      return ok(await opGetGasPrice(cfg));
    },
  });

  registerTool(server, config, {
    name: "estimate_gas",
    description:
      "Estimate gas for a prepared call (to / data / value / from). " +
      "Optional chain=ethereum runs eth_estimateGas on Ethereum mainnet. Research-only. It does not sign or send.",
    category: "chain",
    inputSchema: {
      to: addressSchema.optional(),
      from: addressSchema.optional(),
      data: z.string().optional().describe("Hex calldata"),
      value: z
        .string()
        .optional()
        .describe("Value in wei as decimal string"),
      chain: researchChainField,
    },
    handler: async (args, cfg) => {
      const params = {
        to: args.to as string | undefined,
        from: args.from as string | undefined,
        data: args.data as string | undefined,
        value: args.value as string | undefined,
      };
      if (parseResearchChain(args.chain) === "ethereum") {
        return ok(await ethEstimateGas(cfg, params));
      }
      return ok(await opEstimateGas(cfg, params));
    },
  });

  registerTool(server, config, {
    name: "get_block",
    description:
      "Fetch a block by number (decimal string) or latest. " +
      "Optional chain=ethereum reads Ethereum mainnet (research-only, no signing).",
    category: "chain",
    inputSchema: {
      blockNumber: z
        .string()
        .optional()
        .describe("Block number as decimal string; omit for latest"),
      chain: researchChainField,
    },
    handler: async (args, cfg) => {
      const blockNumber = args.blockNumber as string | undefined;
      if (parseResearchChain(args.chain) === "ethereum") {
        return ok(await ethGetBlock(cfg, blockNumber));
      }
      return ok(await opGetBlock(cfg, blockNumber));
    },
  });

  registerTool(server, config, {
    name: "read_contract",
    description:
      "Read a contract via viem readContract (eth_call). Provide ABI (JSON or human-readable fragment), function name, and args. " +
      "Optional chain=ethereum runs the eth_call on Ethereum mainnet (research-only, no signing). " +
      "On chain=ethereum, optional calls batches up to 20 reads through Multicall3. " +
      "PulseChain read_contract stays a single eth_call.",
    category: "chain",
    inputSchema: {
      address: addressSchema.describe("Contract address"),
      abi: z
        .union([z.string(), z.array(z.unknown())])
        .describe(
          "JSON ABI array, array of ABI items, or human-readable fragment string/array",
        ),
      functionName: z.string().min(1).describe("Function to call"),
      args: z
        .union([z.array(z.unknown()), z.string()])
        .optional()
        .describe("Function args as array or JSON array string"),
      blockNumber: z
        .string()
        .optional()
        .describe("Optional block number (decimal string)"),
      chain: researchChainField,
      calls: z
        .array(
          z.object({
            address: addressSchema,
            abi: z.union([z.string(), z.array(z.unknown())]),
            functionName: z.string().min(1),
            args: z.union([z.array(z.unknown()), z.string()]).optional(),
          }),
        )
        .max(20)
        .optional()
        .describe(
          "Ethereum only. When chain=ethereum, these reads are batched through Multicall3 (max 20). PulseChain rejects this field so a single eth_call is not mistaken for a batch.",
        ),
    },
    handler: async (args, cfg) => {
      const calls = args.calls as
        | Array<{
            address: string;
            abi: unknown;
            functionName: string;
            args?: unknown;
          }>
        | undefined;
      if (parseResearchChain(args.chain) === "ethereum") {
        if (calls && calls.length > 0) {
          return ok(await ethMulticall(cfg, calls));
        }
        return ok(
          await ethReadContract(cfg, {
            address: args.address as string,
            abi: args.abi,
            functionName: args.functionName as string,
            args: args.args,
            blockNumber: args.blockNumber as string | undefined,
          }),
        );
      }
      if (calls && calls.length > 0) {
        throw new AppError(
          "Batch multicall is research-only on Ethereum. Pass chain=ethereum. PulseChain read_contract remains a single eth_call.",
          "VALIDATION_ERROR",
        );
      }
      return ok(
        await opReadContract(cfg, {
          address: args.address as string,
          abi: args.abi,
          functionName: args.functionName as string,
          args: args.args,
          blockNumber: args.blockNumber as string | undefined,
        }),
      );
    },
  });

  registerTool(server, config, {
    name: "prepare_transaction",
    description:
      "Build an unsigned transaction object (to, data, value, gas/fee estimates). " +
      "NEVER signs or broadcasts. " +
      PREPARE_UNSIGNED_WARNING,
    category: "chain",
    inputSchema: {
      to: addressSchema,
      data: z.string().optional().describe("Hex calldata (default 0x)"),
      value: z
        .string()
        .optional()
        .describe("Value in wei as decimal string (default 0)"),
      from: addressSchema.optional().describe("Optional sender for gas estimate"),
      gas: z
        .string()
        .optional()
        .describe("Optional gas limit; estimated if omitted"),
    },
    handler: async (args, cfg) =>
      ok(
        await opPrepareTransaction(cfg, {
          to: args.to as string,
          data: args.data as string | undefined,
          value: args.value as string | undefined,
          from: args.from as string | undefined,
          gas: args.gas as string | undefined,
        }),
        [PREPARE_UNSIGNED_WARNING],
      ),
  });

  registerTool(server, config, {
    name: "pulsex_quote",
    description:
      "Quote an exact-in swap via **PulseX router only** (getAmountsOut V1/V2). " +
      "Not multi-DEX — prefer pulseswap_quote for cross-DEX routes. " +
      "Uses WPLS hop when needed. Advisory size check; does not execute. " +
      "Token symbols: DAI/USDC/USDT = bridged only; use addresses for identity-sensitive paths.",
    category: "chain",
    inputSchema: {
      tokenIn: tokenRefSchema,
      tokenOut: tokenRefSchema,
      amountIn: z
        .string()
        .regex(/^\d+$/)
        .describe("Amount in token base units (integer string)"),
      path: z
        .array(addressSchema)
        .min(2)
        .optional()
        .describe("Optional explicit path; default tokenIn→WPLS→tokenOut"),
      version: z
        .enum(["v1", "v2"])
        .optional()
        .default("v2")
        .describe("PulseX router version (default v2)"),
    },
    handler: async (args, cfg) =>
      ok(
        await opPulsexQuote(cfg, {
          tokenIn: args.tokenIn as string,
          tokenOut: args.tokenOut as string,
          amountIn: args.amountIn as string,
          path: args.path as string[] | undefined,
          version: (args.version as "v1" | "v2" | undefined) ?? "v2",
        }),
      ),
  });

  registerTool(server, config, {
    name: "prepare_swap",
    description:
      "Build unsigned PulseX exact-in swap calldata (swapExactTokensForTokens / ETH variants). " +
      "NEVER signs or broadcasts. " +
      PREPARE_SWAP_WARNINGS.join(" "),
    category: "chain",
    inputSchema: {
      tokenIn: tokenRefSchema,
      tokenOut: tokenRefSchema,
      amountIn: z
        .string()
        .regex(/^\d+$/)
        .describe("Amount in base units (integer string)"),
      recipient: addressSchema.describe("Recipient of output tokens"),
      path: z.array(addressSchema).min(2).optional(),
      version: z.enum(["v1", "v2"]).optional().default("v2"),
      slippageBps: z
        .number()
        .int()
        .min(0)
        .max(10_000)
        .optional()
        .default(50)
        .describe("Slippage in basis points (default 50 = 0.5%)"),
      amountOutMin: z
        .string()
        .regex(/^\d+$/)
        .optional()
        .describe("Explicit min out (overrides slippage)"),
      deadline: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Unix deadline seconds (default now+20m)"),
      from: addressSchema.optional(),
      nativeIn: z
        .boolean()
        .optional()
        .describe("Treat input as native PLS (swapExactETHForTokens)"),
      nativeOut: z
        .boolean()
        .optional()
        .describe("Treat output as native PLS (swapExactTokensForETH)"),
    },
    handler: async (args, cfg) =>
      ok(
        await opPrepareSwap(cfg, {
          tokenIn: args.tokenIn as string,
          tokenOut: args.tokenOut as string,
          amountIn: args.amountIn as string,
          recipient: args.recipient as string,
          path: args.path as string[] | undefined,
          version: (args.version as "v1" | "v2" | undefined) ?? "v2",
          slippageBps: (args.slippageBps as number | undefined) ?? 50,
          amountOutMin: args.amountOutMin as string | undefined,
          deadline: args.deadline as number | undefined,
          from: args.from as string | undefined,
          nativeIn: args.nativeIn as boolean | undefined,
          nativeOut: args.nativeOut as boolean | undefined,
        }),
        [...PREPARE_SWAP_WARNINGS],
      ),
  });

  registerTool(server, config, {
    name: "get_token_allowance",
    description:
      "Read ERC-20 allowance(owner, spender). Does not approve or broadcast. " +
      "Token may be a 0x address or an explicit catalog symbol. " +
      "USDL and LOAN are Liquid Loans symbols, not aliases of DAI or USD. " +
      "For Piteas swaps the spender is the Piteas router. " +
      "Optional chain=ethereum reads allowance on Ethereum mainnet (research-only, no signing). PulseChain symbol rules apply unless chain is ethereum.",
    category: "chain",
    inputSchema: {
      token: z
        .string()
        .min(1)
        .describe("Token address or explicit catalog symbol (USDL, LOAN, WPLS, …)"),
      owner: addressSchema.describe("Token holder"),
      spender: addressSchema.describe("Approved spender, such as a router"),
      chain: researchChainField,
    },
    handler: async (args, cfg) => {
      if (parseResearchChain(args.chain) === "ethereum") {
        return ok(
          await ethGetTokenAllowance(
            cfg,
            String(args.token),
            String(args.owner),
            String(args.spender),
          ),
        );
      }
      const token = resolveTokenAddress(String(args.token));
      const data = await readErc20Allowance(
        cfg,
        token,
        String(args.owner),
        String(args.spender),
      );
      return ok({
        ...data,
        ...(tokenLabelFields(token) ?? {}),
      });
    },
  });

  registerTool(server, config, {
    name: "omnibridge_info",
    description:
      "Research-only status for the official PulseChain OmniBridge (bridge.pulsechain.com). " +
      "Returns the Ethereum and PulseChain token and PLS mediator addresses, whether implementation() " +
      "shows an upgradeable proxy, the mediator owner() (separate from the upgradeability owner), the mediator on the other side, and curated bridged-versus-state-fork " +
      "pairs (e* vs the same-address copy, including the pHEX exception), and public AMB views " +
      "(required confirmations, max gas per tx, required signatures, gas price, validator contract, " +
      "deployed block, AMB owner, active message id, source and destination chain ids, bridgeMode, " +
      "bridge interface version, and the validator set) " +
      "plus the mediator request gas limit, bridge interface version, fee-manager address " +
      "(feeManagerContract(), with a feeManager() fallback when that view is absent or zero), feeManagerMode " +
      "(a public getFeeManagerMode view, not a computed fee quote and not a transaction), fee-manager reward address, " +
      "gasLimitManager, forwardingRulesManager, and tokenFactory. " +
      "allowReentrantRequests is the public AMB flag. tokenFactoryOwner and forwardingRulesManagerOwner are owner() on those contracts when they are set. gasLimitManagerState includes that manager's owner. " +
      "messageSender and messageSourceChainId are the AMB in-flight execution context, not a historical sender. " +
      "Optional messageId is a public view of whether " +
      "that id is stored, failed, or not stored, its messageHash, the storedByteLength of the stored payload, " +
      "how many signatures are collected, messageCallStatus, numAffirmationsSigned, affirmationsSigned, messagesSigned, messageFixed, transactionHash, requiredSignatures, whether the collected message or affirmation count meets that threshold, and an outcome label. " +
      "A missing count stays null and is not treated as zero. Signature bytes are not returned. " +
      "A stored payload long enough for the public AMB header also returns that header (selector, dataSelectorName when known, and data length only, not calldata). It is not relayed or retried. " +
      "Message rows are deduped by AMB bridge address; sharedAmbWith lists mediator roles that share that bridge. " +
      "Optional messageId also reports maxGasPerTx, gasLimitWithinMax as a pure comparison, and alreadyProcessed from isAlreadyProcessed on the collected signature count. Signature bytes are not returned. " +
      "When gasLimitManager is set, gasLimitManagerState reports the public default and per-selector ceilings. A zero mapping means unset, not a zero-gas transaction. " +
      "defaultLimits are the public address(0) limit slots, not a token's limits. wplsContract is the wrapped PLS pointer on a PLS mediator and is not an e* token. feeManagerRewards is rewardAddressList when that view exists. tokenFactoryImage is the factory template, not a bridged token. " +
      "Does not relay, sign, or send a bridge transaction. Research only. PulseChain mediators use the PulseChain RPC. " +
      "Ethereum mediator live fields need ETHEREUM_RPC_URLS or ETHEREUM_RPC_URL; otherwise those fields say Ethereum RPC is not configured.",
    category: "chain",
    inputSchema: {
      messageId: z
        .string()
        .regex(/^0x[a-fA-F0-9]{64}$/)
        .optional()
        .describe(
          "Optional 32-byte AMB message id. View of stored or failed state only. Not relayed.",
        ),
    },
    handler: async (args, cfg) =>
      ok(await omnibridgeInfo(cfg, args.messageId as string | undefined)),
  });

  registerTool(server, config, {
    name: "bridged_token_lookup",
    description:
      "Research-only. Given a token address on Ethereum or PulseChain, resolve the OmniBridge counterpart. " +
      "Uses the PulseChain home mediator homeTokenAddress and foreignTokenAddress, and a curated map for " +
      "eWETH, eDAI, eUSDC, eUSDT, eWBTC, and eHEX when the mediator does not answer. Returns both addresses, " +
      "the label bridged via OmniBridge, and identity notes that separate the bridged token from the " +
      "same-address state-fork copy (pHEX remains the preferred HEX). Optional amount is a base-unit view " +
      "of withinLimit and withinExecutionLimit. It also reports decimal shift, spent and executed totals " +
      "(the 1-arg day views, or the 2-arg views with getCurrentDay() when a 1-arg view is absent), " +
      "the mediator day, remaining daily and execution headroom, executionMaxPerTx, maxAvailablePerTx " +
      "(the mediator's own view, separate from maxPerTx and from dailyRemaining), the bridged token totalSupply, " +
      "and mediatorBalance of the Ethereum original on the PulseChain token mediator. " +
      "When a counterpart is resolved and the home mediator answered, it includes registration: " +
      "isRegisteredAsNativeToken, isBridgedTokenDeployAcknowledged, the home mediator bridgedTokenAddress, and nativeTokenAddress. " +
      "nativeTokenAddress is the reverse view of the PulseChain token. Neither address replaces the resolved pair. The same-address state-fork copy is still not the bridged token. pHEX remains the preferred HEX exception. " +
      "limits include the no-arg requestGasLimit and tokenRequestGasLimit, which is requestGasLimit(token). Neither is a transaction. " +
      "mappingProbe is the raw home and foreign mediator views and does not choose a counterpart when both are set. " +
      "forkLockedBalance is balanceOf the home mediator on the same-address state-fork token. It is not the bridged e* balance. " +
      "When the home mediator fee manager is set and a counterpart is resolved, it also returns the public getFee view " +
      "for the Ethereum original (homeToForeign and foreignToHome). When amount is supplied, calculatedFee is the public calculateFee view for that amount. " +
      "The fee manager is feeManagerContract(), or feeManager() when that view is absent. " +
      "That view is not collected, not a relay, and not a transaction. " +
      "It also reads balanceOf the home mediator on the bridged token. That figure is not totalSupply and not inflow. " +
      "limits and ethereumMediatorLimits include recentDays: up to the last 8 mediator-day spent and executed counters. They are not USD inflow or outflow. " +
      "When ETHEREUM_RPC_URLS or ETHEREUM_RPC_URL is set, it also reads balanceOf the Ethereum token mediator, " +
      "mediatorBalance on that mediator, and ethereumMediatorLimits, including decimal shift, day totals, and that mediator's tokenRequestGasLimit. " +
      "The Ethereum mediator bridgedTokenAddress is not the PulseChain e* token and is not used as the counterpart. " +
      "It also returns forwarding (the token-wide public rule), interest (implementation and cash threshold only), and gasCeilings. " +
      "Those views do not invest, withdraw, relay, or send. " +
      "bridgedContract reads bridgeContract, version, interface version, and mintingFinished on the bridged token. bridgeContract does not replace the resolved address. " +
      "Does not relay or sign. Research only. Works with PulseChain RPC alone.",
    category: "chain",
    inputSchema: {
      address: addressSchema.describe(
        "Token address on Ethereum or PulseChain (the e* token or the Ethereum original)",
      ),
      amount: z
        .string()
        .regex(/^\d+$/)
        .optional()
        .describe(
          "Optional token base units. View-only withinLimit / withinExecutionLimit check. Not sent.",
        ),
    },
    handler: async (args, cfg) =>
      ok(
        await bridgedTokenLookup(
          cfg,
          String(args.address),
          args.amount as string | undefined,
        ),
      ),
  });

  // Slim (default) hides the 15 deprecated pulsechain_* aliases.
  // PULSECHAIN_TOOL_PROFILE=full registers them for older prompts.
  if ((config.toolProfile ?? "slim") !== "full") {
    return;
  }

  // -------------------------------------------------------------------------
  // Legacy scaffold tools (pulsechain_* names — kept for compatibility)
  // Descriptions lead with DEPRECATED and point at canonical replacements.
  // -------------------------------------------------------------------------

  registerTool(server, config, {
    name: "pulsechain_chain_id",
    description:
      "DEPRECATED: Prefer pulsechain_health for configured chain id and network. " +
      "Return the PulseChain chain ID and configured RPC URL.",
    category: "chain",
    inputSchema: {},
    handler: async (_args, cfg) =>
      ok({
        chainId: chainIdForConfig(cfg),
        rpcUrl: cfg.rpcUrl,
      }),
  });

  registerTool(server, config, {
    name: "pulsechain_block_number",
    description:
      "DEPRECATED: Prefer get_block. Fetch the latest block number from PulseChain RPC.",
    category: "chain",
    inputSchema: {},
    handler: async (_args, cfg) => {
      const n = await getBlockNumber(cfg);
      return ok({ blockNumber: n.toString() });
    },
  });

  registerTool(server, config, {
    name: "pulsechain_get_block",
    description:
      "DEPRECATED: Prefer get_block. Fetch a block by number (or latest). Returns summary fields.",
    category: "chain",
    inputSchema: {
      blockNumber: z
        .string()
        .optional()
        .describe("Block number as decimal string; omit for latest"),
    },
    handler: async (args, cfg) => {
      const raw = args.blockNumber as string | undefined;
      const block =
        raw === undefined || raw === ""
          ? await getBlock(cfg, "latest")
          : await getBlock(cfg, BigInt(raw));
      return ok(block);
    },
  });

  registerTool(server, config, {
    name: "pulsechain_get_balance",
    description:
      "DEPRECATED: Prefer get_balance. Get native PLS balance for an address.",
    category: "chain",
    inputSchema: {
      address: addressSchema,
    },
    handler: async (args, cfg) => {
      const data = await getNativeBalance(cfg, args.address as string);
      return ok(data);
    },
  });

  registerTool(server, config, {
    name: "pulsechain_get_transaction",
    description:
      "DEPRECATED: Prefer get_transaction. Fetch a transaction by hash from RPC.",
    category: "chain",
    inputSchema: {
      hash: txHashSchema,
    },
    handler: async (args, cfg) => {
      const data = await getTransaction(cfg, args.hash as string);
      return ok(data);
    },
  });

  registerTool(server, config, {
    name: "pulsechain_get_receipt",
    description:
      "DEPRECATED: Prefer get_transaction (includes receipt when available). " +
      "Fetch a transaction receipt by hash from RPC.",
    category: "chain",
    inputSchema: {
      hash: txHashSchema,
    },
    handler: async (args, cfg) => {
      const data = await getTransactionReceipt(cfg, args.hash as string);
      return ok(data);
    },
  });

  registerTool(server, config, {
    name: "pulsechain_estimate_gas",
    description:
      "DEPRECATED: Prefer estimate_gas. Estimate gas for a call (to/data/value/from).",
    category: "chain",
    inputSchema: {
      to: addressSchema.optional(),
      from: addressSchema.optional(),
      data: z.string().optional().describe("Hex calldata"),
      value: z.string().optional().describe("Value in wei as decimal string"),
    },
    handler: async (args, cfg) => {
      const data = await estimateGas(cfg, {
        to: args.to as string | undefined,
        from: args.from as string | undefined,
        data: args.data as string | undefined,
        value: args.value as string | undefined,
      });
      return ok(data);
    },
  });

  registerTool(server, config, {
    name: "pulsechain_eth_call",
    description:
      "DEPRECATED: Prefer read_contract. Execute eth_call against a contract (read-only).",
    category: "chain",
    inputSchema: {
      to: addressSchema,
      data: z.string().describe("Hex calldata"),
      from: addressSchema.optional(),
      value: z.string().optional(),
    },
    handler: async (args, cfg) => {
      const data = await ethCall(cfg, {
        to: args.to as string,
        data: args.data as string,
        from: args.from as string | undefined,
        value: args.value as string | undefined,
      });
      return ok(data);
    },
  });

  registerTool(server, config, {
    name: "pulsechain_gas_price",
    description:
      "DEPRECATED: Prefer get_gas_price. Current gas price from PulseChain RPC.",
    category: "chain",
    inputSchema: {},
    handler: async (_args, cfg) => ok(await getGasPrice(cfg)),
  });

  registerTool(server, config, {
    name: "pulsechain_erc20_metadata",
    description:
      "DEPRECATED: Prefer get_token_balance. Read ERC-20 name/symbol/decimals via multicall.",
    category: "chain",
    inputSchema: {
      token: addressSchema,
    },
    handler: async (args, cfg) =>
      ok(await getErc20Metadata(cfg, args.token as string)),
  });

  registerTool(server, config, {
    name: "pulsechain_erc20_balances",
    description:
      "DEPRECATED: Prefer get_token_balance. " +
      "Batch ERC-20 balanceOf for multiple tokens owned by one address (multicall).",
    category: "chain",
    inputSchema: {
      owner: addressSchema,
      tokens: z
        .array(addressSchema)
        .min(1)
        .max(50),
    },
    handler: async (args, cfg) => {
      const balances = await batchErc20Balances(
        cfg,
        args.owner as string,
        args.tokens as string[],
        true,
      );
      return ok({ balances });
    },
  });

  registerTool(server, config, {
    name: "pulsechain_account_txlist",
    description:
      "DEPRECATED: Prefer get_transaction_history. " +
      "List recent transactions for an address via BlockScout explorer API.",
    category: "chain",
    inputSchema: {
      address: addressSchema,
      page: z.number().int().min(1).default(1),
      offset: z.number().int().min(1).max(100).default(10),
    },
    handler: async (args, cfg) => {
      const data = await getAccountTxList(
        cfg,
        args.address as string,
        (args.page as number) ?? 1,
        (args.offset as number) ?? 10,
      );
      return ok(data);
    },
  });

  registerTool(server, config, {
    name: "pulsechain_token_transfers",
    description:
      "DEPRECATED: Prefer get_token_transfers. " +
      "ERC-20 token transfers for an address (explorer).",
    category: "chain",
    inputSchema: {
      address: addressSchema,
      contractAddress: addressSchema.optional(),
      page: z.number().int().min(1).default(1),
      offset: z.number().int().min(1).max(100).default(10),
    },
    handler: async (args, cfg) => {
      const data = await getAccountTokenTransfers(cfg, args.address as string, {
        contractAddress: args.contractAddress as string | undefined,
        page: (args.page as number) ?? 1,
        offset: (args.offset as number) ?? 10,
      });
      return ok(data);
    },
  });

  registerTool(server, config, {
    name: "pulsechain_token_info",
    description:
      "DEPRECATED: Prefer get_token_info. " +
      "Token metadata with soft-fail fallbacks: BlockScout getToken → v2 tokens " +
      "API → RPC ERC-20 name/symbol/decimals (and CORE_TOKENS for known assets). " +
      "Does not hard-fail when explorer returns HTTP 400/500.",
    category: "chain",
    inputSchema: {
      contractAddress: addressSchema,
    },
    handler: async (args, cfg) => {
      const contractAddress = args.contractAddress as string;
      const errors: string[] = [];

      const identity = tokenLabelFields(contractAddress) ?? {};

      // 1) Classic explorer getToken
      try {
        const info = await getTokenInfo(cfg, contractAddress);
        if (info && (typeof info !== "object" || Object.keys(info as object).length > 0)) {
          return ok({
            contractAddress,
            source: "explorer_getToken",
            partial: false,
            data: info,
            ...identity,
          });
        }
      } catch (err) {
        errors.push(
          err instanceof ExplorerError || err instanceof Error
            ? err.message
            : "getToken failed",
        );
      }

      // 2) BlockScout v2 token endpoint
      try {
        const v2 = await getTokenInfoV2(cfg, contractAddress);
        if (v2) {
          return ok({
            contractAddress,
            source: "explorer_v2",
            partial: true,
            data: v2,
            explorer_errors: errors.length ? errors : undefined,
            ...identity,
          });
        }
      } catch (err) {
        errors.push(err instanceof Error ? err.message : "getTokenInfoV2 failed");
      }

      // 3) RPC multicall metadata (+ core registry)
      try {
        const meta = await getErc20Metadata(cfg, contractAddress);
        const known = knownCoreToken(contractAddress);
        return ok({
          contractAddress,
          source: known ? "rpc_core_registry" : "rpc_erc20",
          partial: true,
          data: {
            name: meta.name,
            symbol: meta.symbol,
            decimals: String(meta.decimals),
            contractAddress: meta.address,
          },
          note: "Explorer endpoints failed; metadata from live RPC (and CORE_TOKENS when known).",
          explorer_errors: errors.length ? errors : undefined,
          ...identity,
        });
      } catch (err) {
        errors.push(err instanceof Error ? err.message : "rpc metadata failed");
      }

      // Soft partial failure rather than uncaught throw
      return ok({
        contractAddress,
        source: "none",
        partial: true,
        data: null,
        error: "All token-info sources failed (explorer + RPC)",
        explorer_errors: errors,
        ...identity,
      });
    },
  });

  registerTool(server, config, {
    name: "pulsechain_get_logs",
    description:
      "DEPRECATED: Prefer blockscout_event_logs. " +
      "Query event logs via explorer API (address/topics/blocks). " +
      "When the returned row count hits offset, truncated=true with a window object; this is not full history.",
    category: "chain",
    inputSchema: {
      address: addressSchema.optional(),
      fromBlock: z.union([z.number(), z.string()]).optional(),
      toBlock: z.union([z.number(), z.string()]).optional(),
      topic0: z.string().optional(),
      page: z.number().int().min(1).default(1),
      offset: z.number().int().min(1).max(1000).default(100),
    },
    handler: async (args, cfg) => {
      const fromBlock = args.fromBlock as number | string | undefined;
      const toBlock = args.toBlock as number | string | undefined;
      const page = (args.page as number) ?? 1;
      const offset = (args.offset as number) ?? 100;
      const data = await getLogs(cfg, {
        address: args.address as string | undefined,
        fromBlock,
        toBlock,
        topic0: args.topic0 as string | undefined,
        page,
        offset,
      });
      const { truncated, window } = explorerLogsWindow(data, {
        fromBlock,
        toBlock,
        page,
        offset,
      });
      return ok({
        logs: data,
        truncated,
        window,
        note: EXPLORER_LOGS_NOT_FULL_HISTORY,
      });
    },
  });
}

export {
  PREPARE_SWAP_WARNINGS,
  PREPARE_UNSIGNED_WARNING,
  applySlippageBps,
  buildSwapPath,
  opGetBalance,
  opGetPortfolio,
  opGetTokenBalance,
  opGetTokenTransfers,
  opPrepareSwap,
  opPrepareTransaction,
  opPulsexQuote,
  opReadContract,
  resolveTokenAddress,
} from "./operations.js";
