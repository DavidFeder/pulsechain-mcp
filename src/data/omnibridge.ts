/**
 * Research-only reads for the official PulseChain OmniBridge
 * (https://bridge.pulsechain.com). No relay, signing, or bridge transactions.
 *
 * Token mapping uses the PulseChain home mediator. The Ethereum mediator's
 * bridgedTokenAddress is a different contract and is not the PulseChain e* token.
 */

import {
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  isAddressEqual,
  parseAbi,
  toFunctionSelector,
  zeroAddress,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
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
} from "../constants.js";
import type { AppConfig } from "../types.js";
import { AppError } from "../utils/errors.js";
import {
  ETHEREUM_EP_GUIDANCE,
  ETHEREUM_USDC_ADDRESS,
  SAME_ADDRESS_DISTINCTION,
  ethereumPairByAddress,
} from "./researchChain.js";
import { bridgeMessageOutcome, decodeAmbMessage } from "./ambMessage.js";
import {
  chainIdForConfig,
  getPublicClient,
  getVerifiedEthereumClient,
} from "./rpc.js";

export const OMNIBRIDGE_URL = "https://bridge.pulsechain.com";

export const ETHEREUM_RPC_NOT_CONFIGURED =
  "Ethereum RPC is not configured (ETHEREUM_RPC_URLS and ETHEREUM_RPC_URL are unset). PulseChain OmniBridge reads do not need it.";

/** EIP-1967 implementation slot. These mediators leave it empty. */
const EIP1967_IMPL_SLOT =
  "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc" as const;

const MEDIATOR_ABI = parseAbi([
  "function implementation() view returns (address)",
  "function upgradeabilityOwner() view returns (address)",
  "function mediatorContractOnOtherSide() view returns (address)",
  "function bridgeContract() view returns (address)",
  "function isInitialized() view returns (bool)",
  "function getBridgeMode() view returns (bytes4)",
  "function homeTokenAddress(address) view returns (address)",
  "function foreignTokenAddress(address) view returns (address)",
  "function dailyLimit(address) view returns (uint256)",
  "function executionDailyLimit(address) view returns (uint256)",
  "function minPerTx(address) view returns (uint256)",
  "function maxPerTx(address) view returns (uint256)",
  "function maxAvailablePerTx(address) view returns (uint256)",
  "function isTokenRegistered(address) view returns (bool)",
  "function isRegisteredAsNativeToken(address) view returns (bool)",
  "function isBridgedTokenDeployAcknowledged(address) view returns (bool)",
  "function bridgedTokenAddress(address) view returns (address)",
  "function decimalShift(address) view returns (int256)",
  "function decimalShift() view returns (int256)",
  "function totalSpentPerDay(address) view returns (uint256)",
  "function totalSpentPerDay(address,uint256) view returns (uint256)",
  "function totalExecutedPerDay(address) view returns (uint256)",
  "function totalExecutedPerDay(address,uint256) view returns (uint256)",
  "function withinLimit(address,uint256) view returns (bool)",
  "function withinExecutionLimit(address,uint256) view returns (bool)",
  "function getCurrentDay() view returns (uint256)",
  "function requiredBlockConfirmations() view returns (uint256)",
  "function maxGasPerTx() view returns (uint256)",
  "function requiredSignatures() view returns (uint256)",
  "function requestGasLimit() view returns (uint256)",
  "function requestGasLimit(address) view returns (uint256)",
  "function feeManagerContract() view returns (address)",
  "function feeManager() view returns (address)",
  "function gasLimitManager() view returns (address)",
  "function forwardingRulesManager() view returns (address)",
  "function tokenFactory() view returns (address)",
  "function getFeeManagerMode() view returns (bytes4)",
  "function HOME_TO_FOREIGN_FEE() view returns (bytes32)",
  "function FOREIGN_TO_HOME_FEE() view returns (bytes32)",
  "function getFee(bytes32,address) view returns (uint256)",
  "function calculateFee(bytes32,address,uint256) view returns (uint256)",
  "function gasPrice() view returns (uint256)",
  "function message(bytes32) view returns (bytes)",
  "function messageHash(bytes32) view returns (bytes32)",
  "function failedMessageSender(bytes32) view returns (address)",
  "function executionMaxPerTx(address) view returns (uint256)",
  "function validatorContract() view returns (address)",
  "function deployedAtBlock() view returns (uint256)",
  "function failedMessageReceiver(bytes32) view returns (address)",
  "function failedMessageDataHash(bytes32) view returns (bytes32)",
  "function failedMessageGasLimit(bytes32) view returns (uint256)",
  "function numMessagesSigned(bytes32) view returns (uint256)",
  "function messageCallStatus(bytes32) view returns (bool)",
  "function numAffirmationsSigned(bytes32) view returns (uint256)",
  "function affirmationsSigned(bytes32) view returns (bool)",
  "function messagesSigned(bytes32) view returns (bool)",
  "function messageFixed(bytes32) view returns (bool)",
  "function transactionHash(bytes32) view returns (bytes32)",
  "function messageSender() view returns (address)",
  "function messageSourceChainId() view returns (uint256)",
  "function nativeTokenAddress(address) view returns (address)",
  "function messageId() view returns (bytes32)",
  "function allowReentrantRequests() view returns (bool)",
  "function owner() view returns (address)",
  "function validatorCount() view returns (uint256)",
  "function validators(uint256) view returns (address)",
  "function validatorList() view returns (address[])",
  "function getBridgeValidatorsInterfacesVersion() view returns (uint64,uint64,uint64)",
  "function rewardAddress() view returns (address)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
  "function getBridgeInterfacesVersion() view returns (uint64,uint64,uint64)",
  "function sourceChainId() view returns (uint256)",
  "function destinationChainId() view returns (uint256)",
  "function mediatorBalance(address) view returns (uint256)",
  "function interestImplementation(address) view returns (address)",
  "function minCashThreshold(address) view returns (uint256)",
  "function investedAmount(address) view returns (uint256)",
  "function isInterestSupported(address) view returns (bool)",
  "function interestAmount(address) view returns (uint256)",
  "function forwardingRule(address,address,address) view returns (int256)",
  "function requestGasLimit(bytes4) view returns (uint256)",
  "function requestGasLimit(bytes4,address) view returns (uint256)",
  "function rewardAddressCount() view returns (uint256)",
  "function rewardAddressList() view returns (address[])",
  "function mediator() view returns (address)",
  "function wplsContract() view returns (address)",
  "function tokenImage() view returns (address)",
  "function isAlreadyProcessed(uint256) view returns (bool)",
  "function version() view returns (string)",
  "function getTokenInterfacesVersion() view returns (uint64,uint64,uint64)",
  "function mintingFinished() view returns (bool)",
]);

/** Public execution selectors used by the gas-limit manager. Not a relay. */
const BRIDGE_EXECUTION_SELECTORS = [
  {
    name: "handleBridgedTokens",
    signature: "handleBridgedTokens(address,address,uint256)",
  },
  {
    name: "handleNativeTokens",
    signature: "handleNativeTokens(address,address,uint256)",
  },
  {
    name: "handleBridgedTokensAndCall",
    signature: "handleBridgedTokensAndCall(address,address,uint256,bytes)",
  },
  {
    name: "handleNativeTokensAndCall",
    signature: "handleNativeTokensAndCall(address,address,uint256,bytes)",
  },
  { name: "fixFailedMessage", signature: "fixFailedMessage(bytes32)" },
] as const;

/** MultiTokenForwardingRulesManager wildcard lane. */
const FORWARDING_ANY = getAddress(
  "0xFFfFfFffFFfffFFfFFfFFFFFffFFFffffFfFFFfF",
);

export const OMNIBRIDGE_MEDIATORS = [
  {
    role: "ethereum_token",
    name: "Ethereum token mediator (ForeignOmnibridge)",
    chain: "ethereum",
    chainId: 1,
    address: getAddress("0x1715a3E4A142d8b698131108995174F37aEBA10D"),
  },
  {
    role: "pulsechain_token",
    name: "PulseChain token mediator (HomeOmnibridge)",
    chain: "pulsechain",
    chainId: 369,
    address: getAddress("0x4fD0aaa7506f3d9cB8274bdB946Ec42A1b8751Ef"),
  },
  {
    role: "ethereum_pls",
    name: "Ethereum PLS mediator",
    chain: "ethereum",
    chainId: 1,
    address: getAddress("0xe20E337DB2a00b1C37139c873B92a0AAd3F468bF"),
  },
  {
    role: "pulsechain_pls",
    name: "PulseChain PLS mediator",
    chain: "pulsechain",
    chainId: 369,
    address: getAddress("0x0e18d0d556b652794EF12Bf68B2dC857EF5f3996"),
  },
] as const;

/** Curated major e* pairs. Used when the home mediator does not answer. */
export const BRIDGED_TOKEN_CATALOG = [
  {
    label: "eWETH",
    ethereum: getAddress(FORK_WETH_ADDRESS),
    pulsechain: getAddress(BRIDGED_WETH_ADDRESS),
  },
  {
    label: "eDAI",
    ethereum: getAddress(FORK_DAI_ADDRESS),
    pulsechain: getAddress(BRIDGED_DAI_ADDRESS),
  },
  {
    label: "eUSDC",
    ethereum: getAddress(ETHEREUM_USDC_ADDRESS),
    pulsechain: getAddress(USDC_FROM_ETH_ADDRESS),
  },
  {
    label: "eUSDT",
    ethereum: getAddress(FORK_USDT_ADDRESS),
    pulsechain: getAddress(USDT_FROM_ETH_ADDRESS),
  },
  {
    label: "eWBTC",
    ethereum: getAddress(PWBTC_ADDRESS),
    pulsechain: getAddress(EWBTC_ADDRESS),
  },
  {
    label: "eHEX",
    ethereum: getAddress(HEX_ADDRESS),
    pulsechain: getAddress(EHEX_ADDRESS),
  },
] as const;

const HOME_TOKEN_MEDIATOR = OMNIBRIDGE_MEDIATORS[1].address;
const ETHEREUM_TOKEN_MEDIATOR = OMNIBRIDGE_MEDIATORS[0].address;

const BRIDGE_LABEL = "bridged via OmniBridge";

/** Curated bridged vs state-fork notes. No RPC. */
export function knownBridgePairs() {
  return BRIDGED_TOKEN_CATALOG.map((row) => {
    const pair = ethereumPairByAddress(row.ethereum);
    const phex = isAddressEqual(row.ethereum, getAddress(HEX_ADDRESS));
    return {
      label: row.label,
      bridgeLabel: BRIDGE_LABEL,
      ethereum: {
        chainId: 1 as const,
        address: row.ethereum,
        symbol: pair?.ethereumSymbol ?? null,
      },
      pulsechainStateFork: {
        chainId: 369 as const,
        address: row.ethereum,
        label: pair?.stateForkLabel ?? "state-fork copy",
        sameAddressAsEthereumOriginal: true as const,
      },
      pulsechainBridged: {
        chainId: 369 as const,
        address: row.pulsechain,
        label: row.label,
        sameAddressAsEthereumOriginal: false as const,
      },
      phexException: phex,
      note: pair?.guidance ?? SAME_ADDRESS_DISTINCTION,
    };
  });
}

type MediatorSpec = (typeof OMNIBRIDGE_MEDIATORS)[number];

export interface MediatorStatus {
  role: MediatorSpec["role"];
  name: string;
  chain: "ethereum" | "pulsechain";
  chainId: number;
  address: Address;
  official: true;
  live: boolean;
  unavailableReason?: string;
  proxy?: boolean;
  proxyKind?: string;
  implementation?: Address | null;
  eip1967Proxy?: boolean | null;
  upgradeabilityOwner?: Address | null;
  /** owner(). Separate from upgradeabilityOwner. Null when the view is absent or zero. */
  owner?: Address | null;
  mediatorContractOnOtherSide?: Address | null;
  bridgeContract?: Address | null;
  initialized?: boolean | null;
  bridgeMode?: string | null;
  kindNote?: string;
  amb?: {
    address: Address;
    requiredBlockConfirmations: string | null;
    maxGasPerTx: string | null;
    requiredSignatures: string | null;
    gasPrice: string | null;
    validatorContract: Address | null;
    deployedAtBlock: string | null;
    owner: Address | null;
    activeMessageId: Hex | null;
    sourceChainId: string | null;
    destinationChainId: string | null;
    /** getBridgeMode() on the AMB. Not the mediator mode. */
    bridgeMode: Hex | null;
    bridgeInterfacesVersion: string | null;
    /** AMB decimalShift() with no arguments. Not the per-token mediator shift. */
    decimalShift: string | null;
    /** In-flight execution context. Null when idle, zero, or the view is absent. Not a historical sender. */
    messageSender: Address | null;
    /** In-flight source chain. Null when the view is absent. Not a historical chain id. */
    messageSourceChainId: string | null;
    /** Public allowReentrantRequests(). Null when the view is absent. Not a relay. */
    allowReentrantRequests: boolean | null;
    validators: AmbValidatorSet | null;
    note: string;
  };
  requestGasLimit?: string | null;
  feeManager?: Address | null;
  /** Public getFeeManagerMode view. Not a computed fee quote and not a transaction. */
  feeManagerMode?: Hex | null;
  feeManagerReward?: Address | null;
  /** owner() on the fee manager. Null when the fee manager or the view is absent. */
  feeManagerOwner?: Address | null;
  gasLimitManager?: Address | null;
  /** Public ceilings on the gas-limit manager. Null when that manager is absent. */
  gasLimitManagerState?: {
    manager: Address;
    owner: Address | null;
    defaultGasLimit: string | null;
    selectors: Array<{
      name: string;
      selector: Hex;
      gasLimit: string | null;
      unset: boolean | null;
    }>;
    note: string;
  } | null;
  forwardingRulesManager?: Address | null;
  /** owner() on the forwarding-rules manager. Null when that manager or the view is absent. */
  forwardingRulesManagerOwner?: Address | null;
  tokenFactory?: Address | null;
  /** owner() on the token factory. Null when that factory or the view is absent. */
  tokenFactoryOwner?: Address | null;
  /**
   * tokenImage() on the token factory. The deployment template, not a bridged e* token.
   * Null when the factory or the view is absent.
   */
  tokenFactoryImage?: Address | null;
  /**
   * Public limit views for address(0). The 18-decimal default slots, not a token's limits.
   * Null when every view is absent.
   */
  defaultLimits?: {
    dailyLimit: string | null;
    executionDailyLimit: string | null;
    maxPerTx: string | null;
    minPerTx: string | null;
    executionMaxPerTx: string | null;
    note: string;
  } | null;
  /**
   * wplsContract() on a PLS mediator. Null when the view is absent, including token mediators.
   * Not an e* token and not the state-fork copy.
   */
  wplsContract?: Address | null;
  /**
   * rewardAddressList() on the fee manager. Null when the fee manager is absent.
   * rewardAddress() remains feeManagerReward and may be absent on its own.
   */
  feeManagerRewards?: {
    count: string | null;
    addresses: Address[];
    truncated: boolean;
    mediator: Address | null;
    note: string;
  } | null;
  bridgeInterfacesVersion?: string | null;
}

interface AmbValidatorSet {
  contract: Address;
  count: string | null;
  requiredSignatures: string | null;
  addresses: Address[];
  truncated: boolean;
  owner: Address | null;
  interfacesVersion: string | null;
  note: string;
}

function shortError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.length > 280 ? `${msg.slice(0, 280)}…` : msg;
}

function nonZeroWord(value: Hex | undefined): Hex | null {
  if (!value || /^0x0*$/i.test(value)) return null;
  return value;
}

/** Decoded byte length of an ABI `bytes` payload. Null when it is not stored. */
function hexByteLength(payload: Hex | undefined): number | null {
  if (!payload || payload === "0x" || payload.length <= 2) return null;
  return (payload.length - 2) / 2;
}

function nonZero(addr: string | null | undefined): Address | null {
  if (!addr) return null;
  try {
    const checksummed = getAddress(addr);
    return isAddressEqual(checksummed, zeroAddress) ? null : checksummed;
  } catch {
    return null;
  }
}

function catalogFor(address: Address) {
  const hit = BRIDGED_TOKEN_CATALOG.find(
    (pair) =>
      isAddressEqual(pair.ethereum, address) ||
      isAddressEqual(pair.pulsechain, address),
  );
  return hit ?? null;
}

async function callView<T>(
  client: PublicClient,
  to: Address,
  functionName: string,
  args?: readonly unknown[],
): Promise<T> {
  const data = encodeFunctionData({
    abi: MEDIATOR_ABI,
    functionName: functionName as never,
    args: args as never,
  });
  const result = await client.call({ to, data });
  if (!result.data || result.data === "0x") {
    throw new Error(`${functionName} returned empty data`);
  }
  return decodeFunctionResult({
    abi: MEDIATOR_ABI,
    functionName: functionName as never,
    data: result.data,
  }) as T;
}

async function tryView<T>(
  client: PublicClient,
  to: Address,
  functionName: string,
  args?: readonly unknown[],
): Promise<T | undefined> {
  const result = await tryViewResult<T>(client, to, functionName, args);
  return result.ok ? result.value : undefined;
}

async function tryViewResult<T>(
  client: PublicClient,
  to: Address,
  functionName: string,
  args?: readonly unknown[],
): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  try {
    return { ok: true, value: await callView<T>(client, to, functionName, args) };
  } catch (err) {
    return { ok: false, error: shortError(err) };
  }
}

/**
 * feeManagerContract() first. feeManager() when that view reverts or is zero.
 * The same fallback is used for the public getFee read.
 */
const GAS_MANAGER_NOTE =
  "A zero requestGasLimit mapping means unset, not a zero-gas transaction. This read does not relay.";

async function readGasLimitManagerState(
  client: PublicClient,
  manager: Address | null,
) {
  if (!manager) return null;
  const managerOwner = nonZero(await tryView<Address>(client, manager, "owner"));
  const defaultGas = await tryView<bigint>(client, manager, "requestGasLimit");
  const selectors = [];
  for (const row of BRIDGE_EXECUTION_SELECTORS) {
    const selector = toFunctionSelector(row.signature);
    const specific = await tryView<bigint>(client, manager, "requestGasLimit", [
      selector,
    ]);
    selectors.push({
      name: row.name,
      selector,
      gasLimit: specific === undefined ? null : specific.toString(),
      unset: specific === undefined ? null : specific === 0n,
    });
  }
  return {
    manager,
    owner: managerOwner,
    defaultGasLimit: defaultGas?.toString() ?? null,
    selectors,
    note: GAS_MANAGER_NOTE,
  };
}

function chosenGas(
  override: bigint | undefined,
  specific: bigint | undefined,
  fallback: bigint | undefined,
): string | null {
  const chosen =
    override !== undefined && override !== 0n
      ? override
      : specific !== undefined && specific !== 0n
        ? specific
        : fallback;
  return chosen === undefined ? null : chosen.toString();
}

async function readGasCeilings(
  client: PublicClient,
  mediator: Address,
  token: Address,
) {
  const manager = nonZero(
    await tryView<Address>(client, mediator, "gasLimitManager"),
  );
  if (!manager) return null;
  const fallback = await tryView<bigint>(client, manager, "requestGasLimit");
  const selectors = [];
  for (const row of BRIDGE_EXECUTION_SELECTORS) {
    const selector = toFunctionSelector(row.signature);
    const specific = await tryView<bigint>(client, manager, "requestGasLimit", [
      selector,
    ]);
    const override = await tryView<bigint>(client, manager, "requestGasLimit", [
      selector,
      token,
    ]);
    selectors.push({
      name: row.name,
      selector,
      gasLimit: specific === undefined ? null : specific.toString(),
      unset: specific === undefined ? null : specific === 0n,
      tokenOverride: override === undefined ? null : override.toString(),
      tokenUnset: override === undefined ? null : override === 0n,
      effective: chosenGas(override, specific, fallback),
    });
  }
  return {
    manager,
    token,
    defaultGasLimit: fallback?.toString() ?? null,
    selectors,
    note: GAS_MANAGER_NOTE,
  };
}

function forwardingLane(rule: bigint): string {
  if (rule === 1n) return "oracle-driven";
  if (rule === 0n) return "no token-wide rule";
  if (rule === -1n) return "manual";
  return "other";
}

async function readForwardingLane(
  client: PublicClient,
  mediator: Address,
  token: Address,
) {
  const manager = nonZero(
    await tryView<Address>(client, mediator, "forwardingRulesManager"),
  );
  if (!manager) return null;
  const rule = await tryView<bigint>(client, manager, "forwardingRule", [
    token,
    FORWARDING_ANY,
    FORWARDING_ANY,
  ]);
  if (rule === undefined) return null;
  return {
    manager,
    token,
    rule: rule.toString(),
    lane: forwardingLane(rule),
    note: "Token-wide forwardingRule(token, any, any). This is not a destination lane and not a relay.",
  };
}

async function readInterestState(
  client: PublicClient,
  mediator: Address,
  token: Address,
) {
  const implementation = nonZero(
    await tryView<Address>(client, mediator, "interestImplementation", [token]),
  );
  const minCash = await tryView<bigint>(client, mediator, "minCashThreshold", [
    token,
  ]);
  if (!implementation && minCash === undefined) return null;
  const invested = implementation
    ? await tryView<bigint>(client, implementation, "investedAmount", [token])
    : undefined;
  const supported = implementation
    ? await tryView<boolean>(client, implementation, "isInterestSupported", [token])
    : undefined;
  const amount = implementation
    ? await tryView<bigint>(client, implementation, "interestAmount", [token])
    : undefined;
  const implementationOwner = implementation
    ? nonZero(await tryView<Address>(client, implementation, "owner"))
    : null;
  return {
    mediator,
    token,
    implementation,
    implementationOwner,
    minCashThreshold: minCash?.toString() ?? null,
    investedAmount: invested?.toString() ?? null,
    isInterestSupported: supported ?? null,
    interestAmount: amount?.toString() ?? null,
    note: "Public interest views only. This read does not invest, withdraw, or pay interest.",
  };
}

const DEFAULT_LIMITS_NOTE =
  "Public dailyLimit, executionDailyLimit, maxPerTx, minPerTx, and executionMaxPerTx for address(0). These are the 18-decimal default slots, not a token's limits, and not inflow or outflow.";

const FEE_REWARDS_NOTE =
  "Public rewardAddressCount, rewardAddressList, and mediator on the fee manager. rewardAddress() is a separate view and may be absent. This read does not distribute fees.";

const REWARD_LIST_CAP = 32;

async function readDefaultLimits(client: PublicClient, mediator: Address) {
  const daily = await tryView<bigint>(client, mediator, "dailyLimit", [zeroAddress]);
  const execution = await tryView<bigint>(client, mediator, "executionDailyLimit", [
    zeroAddress,
  ]);
  const min = await tryView<bigint>(client, mediator, "minPerTx", [zeroAddress]);
  const max = await tryView<bigint>(client, mediator, "maxPerTx", [zeroAddress]);
  const executionMax = await tryView<bigint>(client, mediator, "executionMaxPerTx", [
    zeroAddress,
  ]);
  if (
    daily === undefined &&
    execution === undefined &&
    min === undefined &&
    max === undefined &&
    executionMax === undefined
  ) {
    return null;
  }
  return {
    dailyLimit: daily?.toString() ?? null,
    executionDailyLimit: execution?.toString() ?? null,
    maxPerTx: max?.toString() ?? null,
    minPerTx: min?.toString() ?? null,
    executionMaxPerTx: executionMax?.toString() ?? null,
    note: DEFAULT_LIMITS_NOTE,
  };
}

async function readFeeManagerRewards(client: PublicClient, feeManager: Address) {
  const count = await tryView<bigint>(client, feeManager, "rewardAddressCount");
  const listed = await tryView<readonly Address[]>(client, feeManager, "rewardAddressList");
  const mediator = nonZero(await tryView<Address>(client, feeManager, "mediator"));
  const addresses: Address[] = [];
  let truncated = false;
  if (listed !== undefined) {
    truncated = listed.length > REWARD_LIST_CAP;
    for (const entry of listed.slice(0, REWARD_LIST_CAP)) {
      const addr = nonZero(entry);
      if (addr) addresses.push(addr);
    }
  }
  return {
    count: count?.toString() ?? null,
    addresses,
    truncated,
    mediator,
    note: FEE_REWARDS_NOTE,
  };
}

async function resolveFeeManager(
  client: PublicClient,
  mediator: Address,
): Promise<Address | null> {
  const fromContract = nonZero(
    await tryView<Address>(client, mediator, "feeManagerContract"),
  );
  if (fromContract) return fromContract;
  return nonZero(await tryView<Address>(client, mediator, "feeManager"));
}

async function readMediator(
  client: PublicClient,
  spec: MediatorSpec,
): Promise<MediatorStatus> {
  const address = spec.address;
  const implementation = nonZero(
    await tryView<Address>(client, address, "implementation"),
  );
  const upgradeOwner = nonZero(
    await tryView<Address>(client, address, "upgradeabilityOwner"),
  );
  const contractOwner = nonZero(await tryView<Address>(client, address, "owner"));
  const otherSide = nonZero(
    await tryView<Address>(client, address, "mediatorContractOnOtherSide"),
  );
  const bridge = nonZero(
    await tryView<Address>(client, address, "bridgeContract"),
  );
  const initialized = await tryView<boolean>(client, address, "isInitialized");
  const mode = await tryView<Hex>(client, address, "getBridgeMode");
  let eip1967Proxy: boolean | null;
  try {
    const slot = await client.getStorageAt({
      address,
      slot: EIP1967_IMPL_SLOT,
    });
    eip1967Proxy = slot ? nonZero(getAddress(`0x${slot.slice(-40)}`)) !== null : false;
  } catch {
    eip1967Proxy = null;
  }
  const live = Boolean(implementation || otherSide || bridge || initialized !== undefined);
  const amb = live && bridge ? await readAmb(client, bridge) : undefined;
  const requestGasLimit = live
    ? (await tryView<bigint>(client, address, "requestGasLimit"))?.toString() ?? null
    : undefined;
  const feeManager = live ? await resolveFeeManager(client, address) : undefined;
  const feeManagerMode = !live
    ? undefined
    : feeManager
      ? ((await tryView<Hex>(client, feeManager, "getFeeManagerMode")) ?? null)
      : null;
  const feeManagerReward = feeManager
    ? nonZero(await tryView<Address>(client, feeManager, "rewardAddress"))
    : undefined;
  const feeManagerRewards = !live
    ? undefined
    : feeManager
      ? await readFeeManagerRewards(client, feeManager)
      : null;
  const feeManagerOwner = !live
    ? undefined
    : feeManager
      ? nonZero(await tryView<Address>(client, feeManager, "owner"))
      : null;
  const gasLimitManager = live
    ? nonZero(await tryView<Address>(client, address, "gasLimitManager"))
    : undefined;
  const gasLimitManagerState = !live
    ? undefined
    : await readGasLimitManagerState(client, gasLimitManager ?? null);
  const forwardingRulesManager = live
    ? nonZero(await tryView<Address>(client, address, "forwardingRulesManager"))
    : undefined;
  const tokenFactory = live
    ? nonZero(await tryView<Address>(client, address, "tokenFactory"))
    : undefined;
  const tokenFactoryOwner = !live
    ? undefined
    : tokenFactory
      ? nonZero(await tryView<Address>(client, tokenFactory, "owner"))
      : null;
  const tokenFactoryImage = !live
    ? undefined
    : tokenFactory
      ? nonZero(await tryView<Address>(client, tokenFactory, "tokenImage"))
      : null;
  const defaultLimits = live ? await readDefaultLimits(client, address) : undefined;
  const wplsContract = live
    ? nonZero(await tryView<Address>(client, address, "wplsContract"))
    : undefined;
  const forwardingRulesManagerOwner = !live
    ? undefined
    : forwardingRulesManager
      ? nonZero(await tryView<Address>(client, forwardingRulesManager, "owner"))
      : null;
  const interfaces = live
    ? await tryView<readonly [bigint, bigint, bigint]>(
        client,
        address,
        "getBridgeInterfacesVersion",
      )
    : undefined;
  const proxy = Boolean(implementation) || eip1967Proxy === true;
  let proxyKind = "not detected";
  if (eip1967Proxy) proxyKind = "eip1967";
  else if (implementation) proxyKind = "upgradeable implementation()";
  else if (eip1967Proxy === false) proxyKind = "not a proxy";
  return {
    role: spec.role,
    name: spec.name,
    chain: spec.chain,
    chainId: spec.chainId,
    address,
    official: true,
    live,
    unavailableReason: live
      ? undefined
      : "Mediator view calls failed on this RPC.",
    proxy: live ? proxy : undefined,
    proxyKind: live ? proxyKind : undefined,
    implementation: live ? implementation : undefined,
    eip1967Proxy: live ? eip1967Proxy : undefined,
    upgradeabilityOwner: live ? upgradeOwner : undefined,
    owner: live ? contractOwner : undefined,
    mediatorContractOnOtherSide: live ? otherSide : undefined,
    bridgeContract: live ? bridge : undefined,
    initialized: live ? (initialized ?? null) : undefined,
    bridgeMode: live ? (mode ?? null) : undefined,
    kindNote: spec.role.endsWith("_pls")
      ? "Native PLS mediator. PLS is not an e* ERC-20. This read does not relay."
      : "Token mediator. A bridged e* asset uses a different PulseChain address from the same-address state-fork copy. pHEX is the preferred HEX exception.",
    amb,
    requestGasLimit,
    feeManager,
    feeManagerMode,
    feeManagerReward,
    feeManagerRewards,
    feeManagerOwner,
    gasLimitManager,
    gasLimitManagerState,
    forwardingRulesManager,
    forwardingRulesManagerOwner,
    tokenFactory,
    tokenFactoryOwner,
    tokenFactoryImage,
    defaultLimits,
    wplsContract,
    bridgeInterfacesVersion: live ? formatBridgeVersion(interfaces) : undefined,
  };
}

function formatBridgeVersion(
  value: readonly [bigint, bigint, bigint] | undefined,
): string | null {
  if (!value) return null;
  return `${value[0].toString()}.${value[1].toString()}.${value[2].toString()}`;
}

async function readAmb(client: PublicClient, bridge: Address) {
  const confirmations = await tryView<bigint>(
    client,
    bridge,
    "requiredBlockConfirmations",
  );
  const maxGas = await tryView<bigint>(client, bridge, "maxGasPerTx");
  const signatures = await tryView<bigint>(client, bridge, "requiredSignatures");
  const gasPrice = await tryView<bigint>(client, bridge, "gasPrice");
  const validator = nonZero(
    await tryView<Address>(client, bridge, "validatorContract"),
  );
  const deployedAt = await tryView<bigint>(client, bridge, "deployedAtBlock");
  const ambOwner = nonZero(await tryView<Address>(client, bridge, "owner"));
  const activeMessage = nonZeroWord(
    await tryView<Hex>(client, bridge, "messageId"),
  );
  const sourceChainId = await tryView<bigint>(client, bridge, "sourceChainId");
  const destinationChainId = await tryView<bigint>(
    client,
    bridge,
    "destinationChainId",
  );
  const bridgeMode = await tryView<Hex>(client, bridge, "getBridgeMode");
  const bridgeInterfaces = await tryView<readonly [bigint, bigint, bigint]>(
    client,
    bridge,
    "getBridgeInterfacesVersion",
  );
  // No-arg AMB decimalShift(). The per-token shift is a different view.
  const decimalShift = await tryView<bigint>(client, bridge, "decimalShift");
  const messageSender = nonZero(
    await tryView<Address>(client, bridge, "messageSender"),
  );
  const messageSourceChainId = await tryView<bigint>(
    client,
    bridge,
    "messageSourceChainId",
  );
  const allowReentrant = await tryView<boolean>(
    client,
    bridge,
    "allowReentrantRequests",
  );
  const validators = validator ? await readValidators(client, validator) : null;
  return {
    address: bridge,
    requiredBlockConfirmations: confirmations?.toString() ?? null,
    maxGasPerTx: maxGas?.toString() ?? null,
    requiredSignatures: signatures?.toString() ?? null,
    gasPrice: gasPrice?.toString() ?? null,
    validatorContract: validator,
    deployedAtBlock: deployedAt?.toString() ?? null,
    owner: ambOwner,
    activeMessageId: activeMessage,
    sourceChainId: sourceChainId?.toString() ?? null,
    destinationChainId: destinationChainId?.toString() ?? null,
    bridgeMode: bridgeMode ?? null,
    bridgeInterfacesVersion: formatBridgeVersion(bridgeInterfaces),
    decimalShift: decimalShift?.toString() ?? null,
    messageSender,
    messageSourceChainId: messageSourceChainId?.toString() ?? null,
    allowReentrantRequests: allowReentrant ?? null,
    validators,
    note: "Public AMB views on the mediator bridgeContract, including the validator set, bridge mode, allowReentrantRequests, and the source and destination chain ids. The decimal shift is the AMB global view, not the per-token mediator shift. messageSender and messageSourceChainId are the in-flight execution context, not a historical sender. Not a relay and not a transaction.",
  };
}

/** Indexed validators(uint256) cap. validatorList() uses a separate cap. */
const VALIDATOR_INDEX_CAP = 8n;
const VALIDATOR_LIST_CAP = 32;

async function readValidators(
  client: PublicClient,
  validator: Address,
): Promise<AmbValidatorSet> {
  const count = await tryView<bigint>(client, validator, "validatorCount");
  const required = await tryView<bigint>(
    client,
    validator,
    "requiredSignatures",
  );
  const validatorOwner = nonZero(
    await tryView<Address>(client, validator, "owner"),
  );
  const interfacesVersion = formatBridgeVersion(
    await tryView<readonly [bigint, bigint, bigint]>(
      client,
      validator,
      "getBridgeValidatorsInterfacesVersion",
    ),
  );
  const listed = await tryView<readonly Address[]>(
    client,
    validator,
    "validatorList",
  );
  const addresses: Address[] = [];
  let truncated = false;
  if (listed !== undefined) {
    truncated = listed.length > VALIDATOR_LIST_CAP;
    for (const entry of listed.slice(0, VALIDATOR_LIST_CAP)) {
      const addr = nonZero(entry);
      if (addr) addresses.push(addr);
    }
  } else if (count !== undefined && count > 0n) {
    const shown = count > VALIDATOR_INDEX_CAP ? VALIDATOR_INDEX_CAP : count;
    truncated = count > VALIDATOR_INDEX_CAP;
    for (let i = 0n; i < shown; i++) {
      const addr = nonZero(
        await tryView<Address>(client, validator, "validators", [i]),
      );
      if (addr) addresses.push(addr);
    }
  }
  return {
    contract: validator,
    count: count?.toString() ?? null,
    requiredSignatures: required?.toString() ?? null,
    addresses,
    truncated,
    owner: validatorOwner,
    interfacesVersion,
    note: "Public validator set on the AMB validator contract. Not a signature and not a relay.",
  };
}

export interface BridgeMessageStatus {
  chain: "ethereum" | "pulsechain";
  chainId: number;
  bridge: Address;
  messageId: Hex;
  status: "stored" | "failed" | "not_stored" | "unavailable";
  /** messageHash(bytes32). Null when the word is zero or the view is absent. */
  messageHash: Hex | null;
  /** Byte length of the stored message payload. Null when it is not stored. */
  storedByteLength: number | null;
  failedSender: Address | null;
  failedReceiver: Address | null;
  failedDataHash: Hex | null;
  /**
   * failedMessageGasLimit(bytes32). Null when the view is absent.
   * Not calldata and not signature bytes.
   */
  failedMessageGasLimit: string | null;
  signaturesCollected: string | null;
  executed: boolean | null;
  /** Decimal string from the AMB. Null when the view is absent. */
  numAffirmationsSigned: string | null;
  affirmationsSigned: boolean | null;
  messagesSigned: boolean | null;
  /** messageFixed(bytes32) on the mediator, not the AMB. */
  messageFixed: boolean | null;
  /** transactionHash(bytes32) on the AMB. Null when the word is zero or the view is absent. */
  transactionHash: Hex | null;
  /**
   * isAlreadyProcessed(numMessagesSigned). Null when the count or the view is absent.
   * Not signature bytes.
   */
  alreadyProcessed: boolean | null;
  /** Public requiredSignatures() on the AMB. Not signature bytes. */
  requiredSignatures: string | null;
  /** signaturesCollected >= requiredSignatures. Null when either view is missing. */
  messagesMeetThreshold: boolean | null;
  /** numAffirmationsSigned >= requiredSignatures. Null when either view is missing. */
  affirmationsMeetThreshold: boolean | null;
  /** Public label from the views above. It does not execute or relay. */
  outcome: "unavailable" | "failed" | "executed" | "pending" | "settled" | "not_stored";
  /** Public AMB maxGasPerTx. Null when the view is absent. Not a gas estimate. */
  maxGasPerTx: string | null;
  /**
   * request.gasLimit <= maxGasPerTx when both parse. Null when either is missing.
   * Pure comparison. Not a gas estimate and not a relay.
   */
  gasLimitWithinMax: boolean | null;
  /** Mediator roles that share this AMB address. Present after bridge-address dedupe. */
  sharedAmbWith?: string[];
  /** Decoded AMB header when the stored payload has one. Null when nothing is stored. */
  request: {
    recognized: boolean;
    messageId: Hex | null;
    messageIdAgrees: boolean | null;
    sender: Address | null;
    executor: Address | null;
    gasLimit: string | null;
    dataType: number | null;
    sourceChainId: string | null;
    destinationChainId: string | null;
    dataSelector: Hex | null;
    /** Known BRIDGE_EXECUTION_SELECTORS name when dataSelector matches. Null when unrecognized. */
    dataSelectorName: string | null;
    dataByteLength: number | null;
    note: string;
  } | null;
  note: string;
}

async function readMessageStatus(
  client: PublicClient,
  spec: MediatorSpec,
  bridge: Address,
  messageId: Hex,
): Promise<BridgeMessageStatus> {
  const stored = await tryView<Hex>(client, bridge, "message", [messageId]);
  const messageHash = nonZeroWord(
    await tryView<Hex>(client, bridge, "messageHash", [messageId]),
  );
  const failedSender = nonZero(
    await tryView<Address>(client, bridge, "failedMessageSender", [messageId]),
  );
  const failedReceiver = nonZero(
    await tryView<Address>(client, bridge, "failedMessageReceiver", [messageId]),
  );
  const failedDataHash = nonZeroWord(
    await tryView<Hex>(client, bridge, "failedMessageDataHash", [messageId]),
  );
  const failedGas = await tryView<bigint>(client, bridge, "failedMessageGasLimit", [
    messageId,
  ]);
  const signed = await tryView<bigint>(client, bridge, "numMessagesSigned", [
    messageId,
  ]);
  const alreadyProcessed =
    signed === undefined
      ? null
      : ((await tryView<boolean>(client, bridge, "isAlreadyProcessed", [signed])) ??
        null);
  const executed = await tryView<boolean>(client, bridge, "messageCallStatus", [
    messageId,
  ]);
  const numAffirmationsSigned = await tryView<bigint>(
    client,
    bridge,
    "numAffirmationsSigned",
    [messageId],
  );
  const affirmationsSigned = await tryView<boolean>(
    client,
    bridge,
    "affirmationsSigned",
    [messageId],
  );
  const messagesSigned = await tryView<boolean>(client, bridge, "messagesSigned", [
    messageId,
  ]);
  const messageFixed = await tryView<boolean>(client, spec.address, "messageFixed", [
    messageId,
  ]);
  const transactionHash = nonZeroWord(
    await tryView<Hex>(client, bridge, "transactionHash", [messageId]),
  );
  const required = await tryView<bigint>(client, bridge, "requiredSignatures");
  const maxGas = await tryView<bigint>(client, bridge, "maxGasPerTx");
  const storedByteLength = hexByteLength(stored);
  const hasStored = storedByteLength !== null;
  const status =
    failedSender || failedReceiver ? "failed" : hasStored ? "stored" : "not_stored";
  const executedFlag = executed ?? null;
  const request = describeStoredRequest(stored, messageId);
  return {
    chain: spec.chain,
    chainId: spec.chainId,
    bridge,
    messageId,
    status,
    messageHash,
    storedByteLength,
    failedSender,
    failedReceiver,
    failedDataHash,
    failedMessageGasLimit: failedGas?.toString() ?? null,
    signaturesCollected: signed?.toString() ?? null,
    executed: executedFlag,
    numAffirmationsSigned: numAffirmationsSigned?.toString() ?? null,
    affirmationsSigned: affirmationsSigned ?? null,
    messagesSigned: messagesSigned ?? null,
    messageFixed: messageFixed ?? null,
    transactionHash,
    alreadyProcessed,
    requiredSignatures: required?.toString() ?? null,
    messagesMeetThreshold: meetsCount(signed, required),
    affirmationsMeetThreshold: meetsCount(numAffirmationsSigned, required),
    outcome: bridgeMessageOutcome({
      status,
      executed: executedFlag,
      transactionHash,
      messageFixed: messageFixed ?? null,
    }),
    maxGasPerTx: maxGas?.toString() ?? null,
    gasLimitWithinMax: gasLimitWithinMax(request?.gasLimit ?? null, maxGas),
    request,
    note:
      status === "failed"
        ? "AMB records this id as a failed message. messageHash is a public view. This read does not relay or retry it."
        : status === "stored"
          ? "AMB still stores this message. messageHash and storedByteLength are public views of the stored payload. This read does not execute, relay, or retry it."
          : "AMB does not currently store this id. It may have been executed already, or it was never submitted. messageHash is a public view. This is not a relay or a retry.",
  };
}

function staticMediator(
  spec: MediatorSpec,
  unavailableReason: string,
): MediatorStatus {
  return {
    role: spec.role,
    name: spec.name,
    chain: spec.chain,
    chainId: spec.chainId,
    address: spec.address,
    official: true,
    live: false,
    unavailableReason,
    kindNote: spec.role.endsWith("_pls")
      ? "Native PLS mediator. PLS is not an e* ERC-20. This read does not relay."
      : "Token mediator. A bridged e* asset uses a different PulseChain address from the same-address state-fork copy. pHEX is the preferred HEX exception.",
  };
}

function parseMessageId(value: string | undefined): Hex | undefined {
  if (value === undefined) return undefined;
  if (!/^0x[a-fA-F0-9]{64}$/.test(value)) {
    throw new AppError(
      "messageId must be a 0x-prefixed 32-byte hex id. It is a view of stored AMB state and is not relayed.",
      "VALIDATION_ERROR",
    );
  }
  return value as Hex;
}

function remaining(limit: bigint | undefined, used: bigint | undefined): string | null {
  if (limit === undefined || used === undefined) return null;
  return (used > limit ? 0n : limit - used).toString();
}

/** Null when either count is missing. A missing count is not treated as zero. */
function meetsCount(
  count: bigint | undefined,
  required: bigint | undefined,
): boolean | null {
  if (count === undefined || required === undefined) return null;
  return count >= required;
}

/** Pure request.gasLimit vs AMB maxGasPerTx comparison. Null when either is missing. */
function gasLimitWithinMax(
  gasLimit: string | null,
  maxGas: bigint | undefined,
): boolean | null {
  if (gasLimit === null || maxGas === undefined) return null;
  try {
    return BigInt(gasLimit) <= maxGas;
  } catch {
    return null;
  }
}

function dataSelectorName(selector: Hex | null): string | null {
  if (!selector) return null;
  for (const row of BRIDGE_EXECUTION_SELECTORS) {
    if (toFunctionSelector(row.signature).toLowerCase() === selector.toLowerCase()) {
      return row.name;
    }
  }
  return null;
}

const RECENT_DAY_CAP = 8;

/** Sample mediator-day counters for day, day-1, … up to 8. Missing views stay null. */
async function readRecentDayCounters(
  client: PublicClient,
  mediator: Address,
  token: Address,
  day: bigint | undefined,
): Promise<Array<{ day: string; spent: string | null; executed: string | null }> | null> {
  if (day === undefined) return null;
  const recentDays: Array<{ day: string; spent: string | null; executed: string | null }> =
    [];
  for (let i = 0; i < RECENT_DAY_CAP; i++) {
    const d = day - BigInt(i);
    if (d < 0n) break;
    const spent = await tryView<bigint>(client, mediator, "totalSpentPerDay", [
      token,
      d,
    ]);
    const executed = await tryView<bigint>(client, mediator, "totalExecutedPerDay", [
      token,
      d,
    ]);
    recentDays.push({
      day: d.toString(),
      spent: spent?.toString() ?? null,
      executed: executed?.toString() ?? null,
    });
  }
  return recentDays;
}

/**
 * Collapse one AMB row per bridge address. Prefer the first non-unavailable row.
 * sharedAmbWith lists mediator roles that pointed at the same bridge.
 */
function dedupeMessagesByBridge(
  rows: Array<BridgeMessageStatus & { mediatorRole: string }>,
): BridgeMessageStatus[] {
  type Bucket = {
    preferred: BridgeMessageStatus & { mediatorRole: string };
    roles: string[];
    index: number;
  };
  const byBridge = new Map<string, Bucket>();
  rows.forEach((row, index) => {
    const key = row.bridge.toLowerCase();
    const existing = byBridge.get(key);
    if (!existing) {
      byBridge.set(key, { preferred: row, roles: [row.mediatorRole], index });
      return;
    }
    existing.roles.push(row.mediatorRole);
    if (
      existing.preferred.status === "unavailable" &&
      row.status !== "unavailable"
    ) {
      existing.preferred = row;
    }
  });
  return [...byBridge.values()]
    .sort((a, b) => a.index - b.index)
    .map(({ preferred, roles }) => {
      const { mediatorRole: _role, ...rest } = preferred;
      return {
        ...rest,
        sharedAmbWith: roles,
        note:
          roles.length > 1
            ? `${rest.note} Multiple mediators share this AMB (${roles.join(", ")}); this is one bridge, not ${roles.length}.`
            : rest.note,
      };
    });
}

export async function omnibridgeInfo(config: AppConfig, messageId?: string) {
  const parsedMessageId = parseMessageId(messageId);
  const pulseClient = getPublicClient(config);
  const byRole = new Map<MediatorSpec["role"], MediatorStatus>();
  for (const spec of OMNIBRIDGE_MEDIATORS) {
    if (spec.chain === "pulsechain") {
      byRole.set(spec.role, await readMediator(pulseClient, spec));
    }
  }
  const ethSpecs = OMNIBRIDGE_MEDIATORS.filter((spec) => spec.chain === "ethereum");
  if (!config.ethereumConfigured) {
    for (const spec of ethSpecs) {
      byRole.set(spec.role, staticMediator(spec, ETHEREUM_RPC_NOT_CONFIGURED));
    }
  } else {
    try {
      const ethClient = await getVerifiedEthereumClient(config);
      for (const spec of ethSpecs) {
        byRole.set(spec.role, await readMediator(ethClient, spec));
      }
    } catch (err) {
      const reason = shortError(err);
      for (const spec of ethSpecs) {
        byRole.set(spec.role, staticMediator(spec, reason));
      }
    }
  }
  const mediators = OMNIBRIDGE_MEDIATORS.map((spec) => {
    const row = byRole.get(spec.role);
    if (!row) throw new Error(`missing mediator status for ${spec.role}`);
    return row;
  });
  const messages = parsedMessageId
    ? await readMessages(config, mediators, parsedMessageId)
    : null;
  return {
    researchOnly: true as const,
    signing: false as const,
    relay: false as const,
    officialUrl: OMNIBRIDGE_URL,
    note:
      "Official PulseChain OmniBridge used by https://bridge.pulsechain.com. " +
      "Research read only. This server does not relay, sign, or send bridge transactions. " +
      (config.network === "testnet"
        ? "These mediator addresses are mainnet. This server's network is testnet."
        : "Mediator addresses are Ethereum mainnet (chain 1) and PulseChain mainnet (chain 369)."),
    serverChainId: chainIdForConfig(config),
    ethereumRpcConfigured: Boolean(config.ethereumConfigured),
    identityRules: ETHEREUM_EP_GUIDANCE,
    assetDistinction: SAME_ADDRESS_DISTINCTION,
    knownPairs: knownBridgePairs(),
    mediators,
    messages,
  };
}

function unavailableMessage(
  messageId: Hex,
  bridge: Address,
  note: string,
  mediatorRole = "unknown",
): BridgeMessageStatus & { mediatorRole: string } {
  return {
    chain: "ethereum",
    chainId: 1,
    bridge,
    messageId,
    status: "unavailable",
    messageHash: null,
    storedByteLength: null,
    failedSender: null,
    failedReceiver: null,
    failedDataHash: null,
    failedMessageGasLimit: null,
    signaturesCollected: null,
    executed: null,
    numAffirmationsSigned: null,
    affirmationsSigned: null,
    messagesSigned: null,
    messageFixed: null,
    transactionHash: null,
    alreadyProcessed: null,
    requiredSignatures: null,
    messagesMeetThreshold: null,
    affirmationsMeetThreshold: null,
    outcome: "unavailable",
    maxGasPerTx: null,
    gasLimitWithinMax: null,
    request: null,
    note,
    mediatorRole,
  };
}

function describeStoredRequest(stored: Hex | undefined, messageId: Hex) {
  if (!stored || hexByteLength(stored) === null) return null;
  const decoded = decodeAmbMessage(stored);
  if (!decoded) {
    return {
      recognized: false as const,
      messageId: null,
      messageIdAgrees: null,
      sender: null,
      executor: null,
      gasLimit: null,
      dataType: null,
      sourceChainId: null,
      destinationChainId: null,
      dataSelector: null,
      dataSelectorName: null,
      dataByteLength: null,
      note: "The stored bytes are shorter than the public AMB header, so the request was not decoded. storedByteLength is the raw length. This read does not execute, relay, or retry.",
    };
  }
  return {
    recognized: true as const,
    messageId: decoded.messageId,
    messageIdAgrees: decoded.messageId.toLowerCase() === messageId.toLowerCase(),
    sender: decoded.sender,
    executor: decoded.executor,
    gasLimit: decoded.gasLimit,
    dataType: decoded.dataType,
    sourceChainId: decoded.sourceChainId,
    destinationChainId: decoded.destinationChainId,
    dataSelector: decoded.dataSelector,
    dataSelectorName: dataSelectorName(decoded.dataSelector),
    dataByteLength: decoded.dataByteLength,
    note: "Public AMB header. Calldata is not returned. This read does not execute, relay, or retry.",
  };
}

async function readMessages(
  config: AppConfig,
  mediators: MediatorStatus[],
  messageId: Hex,
): Promise<BridgeMessageStatus[]> {
  const rows: Array<BridgeMessageStatus & { mediatorRole: string }> = [];
  const pulseClient = getPublicClient(config);
  let ethClient: PublicClient | undefined;
  if (config.ethereumConfigured) {
    try {
      ethClient = await getVerifiedEthereumClient(config);
    } catch (err) {
      ethClient = undefined;
      rows.push(
        unavailableMessage(messageId, zeroAddress, shortError(err), "ethereum"),
      );
    }
  }
  for (const mediator of mediators) {
    if (!mediator.bridgeContract) {
      if (mediator.chain === "ethereum" && !config.ethereumConfigured) {
        rows.push(
          unavailableMessage(
            messageId,
            mediator.address,
            ETHEREUM_RPC_NOT_CONFIGURED,
            mediator.role,
          ),
        );
      }
      continue;
    }
    const client = mediator.chain === "ethereum" ? ethClient : pulseClient;
    if (!client) continue;
    const spec = OMNIBRIDGE_MEDIATORS.find((row) => row.role === mediator.role);
    if (!spec) continue;
    const status = await readMessageStatus(
      client,
      spec,
      mediator.bridgeContract,
      messageId,
    );
    rows.push({ ...status, mediatorRole: mediator.role });
  }
  return dedupeMessagesByBridge(rows);
}

function bridgeIdentity(input: {
  query: Address;
  ethereum: Address | null;
  pulsechain: Address | null;
  found: boolean;
  ambiguous: boolean;
  bridgedLabel: string | null;
}) {
  const pair = input.ethereum ? ethereumPairByAddress(input.ethereum) : undefined;
  const phex = Boolean(
    input.ethereum && isAddressEqual(input.ethereum, getAddress(HEX_ADDRESS)),
  );
  const classification = !input.found
    ? input.ambiguous
      ? "ambiguous"
      : "unknown"
    : input.pulsechain && isAddressEqual(input.query, input.pulsechain)
      ? "pulsechain_bridged"
      : "ethereum_original_and_pulsechain_state_fork";
  return {
    classification,
    bridgeLabel: input.found ? BRIDGE_LABEL : null,
    ethereumOriginal: input.ethereum
      ? {
          chainId: 1 as const,
          address: input.ethereum,
          symbol: pair?.ethereumSymbol ?? null,
        }
      : null,
    pulsechainStateFork: input.ethereum
      ? {
          chainId: 369 as const,
          address: input.ethereum,
          label: pair?.stateForkLabel ?? "state-fork copy",
          sameAddressAsEthereumOriginal: true as const,
          note: phex
            ? "Same address as Ethereum HEX. On PulseChain this is pHEX, the preferred HEX (the state-fork exception)."
            : "Same address as the Ethereum original. On PulseChain this is the state-fork copy, not the bridged token. p* is typically useless.",
        }
      : null,
    pulsechainBridged: input.pulsechain
      ? {
          chainId: 369 as const,
          address: input.pulsechain,
          label: input.bridgedLabel ?? pair?.bridgedLabel ?? BRIDGE_LABEL,
          sameAddressAsEthereumOriginal: false as const,
          note: "PulseChain bridge contract. e* means bridged from Ethereum and is the legitimate bridged asset. It is not the state-fork copy.",
        }
      : null,
    phexException: phex,
    phexNote: phex
      ? "pHEX is the preferred HEX on PulseChain. eHEX is the bridged token at the other address."
      : "p* state-fork copies are typically useless. pHEX is the only preferred exception.",
    epGuidance: ETHEREUM_EP_GUIDANCE,
    assetDistinction: SAME_ADDRESS_DISTINCTION,
    signing: false as const,
    relay: false as const,
  };
}

async function readLimits(
  client: PublicClient,
  token: Address,
  amount?: bigint,
) {
  const daily = await tryView<bigint>(client, HOME_TOKEN_MEDIATOR, "dailyLimit", [token]);
  const execution = await tryView<bigint>(
    client,
    HOME_TOKEN_MEDIATOR,
    "executionDailyLimit",
    [token],
  );
  const min = await tryView<bigint>(client, HOME_TOKEN_MEDIATOR, "minPerTx", [token]);
  const max = await tryView<bigint>(client, HOME_TOKEN_MEDIATOR, "maxPerTx", [token]);
  const maxAvailable = await tryView<bigint>(
    client,
    HOME_TOKEN_MEDIATOR,
    "maxAvailablePerTx",
    [token],
  );
  const executionMax = await tryView<bigint>(
    client,
    HOME_TOKEN_MEDIATOR,
    "executionMaxPerTx",
    [token],
  );
  const registered = await tryView<boolean>(
    client,
    HOME_TOKEN_MEDIATOR,
    "isTokenRegistered",
    [token],
  );
  const shift = await tryView<bigint>(client, HOME_TOKEN_MEDIATOR, "decimalShift", [token]);
  const mediatorGas = await tryView<bigint>(client, HOME_TOKEN_MEDIATOR, "requestGasLimit");
  const tokenGas = await tryView<bigint>(client, HOME_TOKEN_MEDIATOR, "requestGasLimit", [
    token,
  ]);
  let spent = await tryView<bigint>(
    client,
    HOME_TOKEN_MEDIATOR,
    "totalSpentPerDay",
    [token],
  );
  let executed = await tryView<bigint>(
    client,
    HOME_TOKEN_MEDIATOR,
    "totalExecutedPerDay",
    [token],
  );
  const day = await tryView<bigint>(client, HOME_TOKEN_MEDIATOR, "getCurrentDay");
  // 1-arg views are absent on the live home mediator. The 2-arg form needs the day.
  if (spent === undefined && day !== undefined) {
    spent = await tryView<bigint>(client, HOME_TOKEN_MEDIATOR, "totalSpentPerDay", [
      token,
      day,
    ]);
  }
  if (executed === undefined && day !== undefined) {
    executed = await tryView<bigint>(
      client,
      HOME_TOKEN_MEDIATOR,
      "totalExecutedPerDay",
      [token, day],
    );
  }
  const within =
    amount === undefined
      ? undefined
      : await tryView<boolean>(client, HOME_TOKEN_MEDIATOR, "withinLimit", [
          token,
          amount,
        ]);
  const withinExecution =
    amount === undefined
      ? undefined
      : await tryView<boolean>(
          client,
          HOME_TOKEN_MEDIATOR,
          "withinExecutionLimit",
          [token, amount],
        );
  const recentDays = await readRecentDayCounters(
    client,
    HOME_TOKEN_MEDIATOR,
    token,
    day,
  );
  if (
    daily === undefined &&
    execution === undefined &&
    min === undefined &&
    max === undefined &&
    maxAvailable === undefined &&
    executionMax === undefined &&
    registered === undefined &&
    shift === undefined &&
    tokenGas === undefined &&
    mediatorGas === undefined &&
    spent === undefined &&
    executed === undefined &&
    day === undefined &&
    within === undefined &&
    withinExecution === undefined
  ) {
    return null;
  }
  return {
    token,
    mediator: HOME_TOKEN_MEDIATOR,
    isTokenRegistered: registered ?? null,
    dailyLimit: daily?.toString() ?? null,
    executionDailyLimit: execution?.toString() ?? null,
    minPerTx: min?.toString() ?? null,
    maxPerTx: max?.toString() ?? null,
    maxAvailablePerTx: maxAvailable?.toString() ?? null,
    executionMaxPerTx: executionMax?.toString() ?? null,
    decimalShift: shift?.toString() ?? null,
    requestGasLimit: mediatorGas?.toString() ?? null,
    tokenRequestGasLimit: tokenGas?.toString() ?? null,
    totalSpentPerDay: spent?.toString() ?? null,
    totalExecutedPerDay: executed?.toString() ?? null,
    currentDay: day?.toString() ?? null,
    recentDays,
    checkedAmount: amount?.toString() ?? null,
    withinLimit: within ?? null,
    withinExecutionLimit: withinExecution ?? null,
    dailyRemaining: remaining(daily, spent),
    executionRemaining: remaining(execution, executed),
    note: "Contract views on the PulseChain token mediator. Remaining amounts are limit minus spent or executed for the current mediator day. When a 1-arg totalSpentPerDay or totalExecutedPerDay view is absent and getCurrentDay() answered, the 2-arg view is used for that day. recentDays samples up to the last 8 mediator days via the 2-arg counters; these are not USD inflow or outflow. A missing view stays null. executionMaxPerTx is the per-transaction execution cap, separate from maxPerTx. requestGasLimit is the no-arg mediator view. tokenRequestGasLimit is requestGasLimit(token). Neither is a transaction. Not a fee quote, relay, or transaction. maxAvailablePerTx is the mediator's own view, separate from maxPerTx and from dailyRemaining, and is not a fee quote, relay, or transaction.",
  };
}

const TOKEN_FEE_NOTE =
  "Public getFee view for the Ethereum original. calculatedFee is a public calculateFee view for the supplied amount when amount is provided; it is not collected, not a relay, and not a transaction. Null when the view is absent.";

/**
 * Public fee-manager constants and getFee for the Ethereum original.
 * When amount is supplied, also reads calculateFee for each fee type.
 * Null when the fee manager or its fee-type getters are absent. Does not invent 0.
 */
async function readTokenFees(
  client: PublicClient,
  token: Address,
  amount?: bigint,
) {
  const feeManager = await resolveFeeManager(client, HOME_TOKEN_MEDIATOR);
  if (!feeManager) return null;
  const homeToForeignType = await tryView<Hex>(
    client,
    feeManager,
    "HOME_TO_FOREIGN_FEE",
  );
  const foreignToHomeType = await tryView<Hex>(
    client,
    feeManager,
    "FOREIGN_TO_HOME_FEE",
  );
  if (homeToForeignType === undefined || foreignToHomeType === undefined) {
    return null;
  }
  const homeToForeignFee = await tryView<bigint>(client, feeManager, "getFee", [
    homeToForeignType,
    token,
  ]);
  const foreignToHomeFee = await tryView<bigint>(client, feeManager, "getFee", [
    foreignToHomeType,
    token,
  ]);
  let homeCalculated: string | null = null;
  let foreignCalculated: string | null = null;
  if (amount !== undefined) {
    const homeCalc = await tryView<bigint>(client, feeManager, "calculateFee", [
      homeToForeignType,
      token,
      amount,
    ]);
    const foreignCalc = await tryView<bigint>(client, feeManager, "calculateFee", [
      foreignToHomeType,
      token,
      amount,
    ]);
    homeCalculated = homeCalc?.toString() ?? null;
    foreignCalculated = foreignCalc?.toString() ?? null;
  }
  return {
    feeManager,
    homeToForeign: {
      feeType: homeToForeignType,
      fee: homeToForeignFee?.toString() ?? null,
      calculatedFee: homeCalculated,
    },
    foreignToHome: {
      feeType: foreignToHomeType,
      fee: foreignToHomeFee?.toString() ?? null,
      calculatedFee: foreignCalculated,
    },
    note: TOKEN_FEE_NOTE,
  };
}

const REGISTRATION_NOTE =
  "Home mediator bridgedTokenAddress and nativeTokenAddress views. nativeTokenAddress does not replace the resolved address. It is the reverse view of the PulseChain token and is not the state-fork copy. The same-address state-fork copy is still not the bridged token. pHEX remains the preferred HEX exception.";

const ETHEREUM_MEDIATOR_LIMITS_NOTE =
  "Public views on the Ethereum token mediator. bridgedTokenAddress here is not the PulseChain e* token and is not used as the counterpart. tokenRequestGasLimit is requestGasLimit(token), separate from the no-arg requestGasLimit, and is not a transaction. Day totals use the 1-arg view, or the 2-arg view with getCurrentDay() when the 1-arg view is absent. recentDays samples up to the last 8 mediator days via the 2-arg counters; these are not USD inflow or outflow. A missing view stays null. The same-address state-fork copy is still not the bridged token. pHEX remains the preferred HEX exception. This is not a relay.";

async function readRegistration(
  client: PublicClient,
  ethereum: Address,
  pulsechain: Address,
) {
  const native = await tryView<boolean>(
    client,
    HOME_TOKEN_MEDIATOR,
    "isRegisteredAsNativeToken",
    [ethereum],
  );
  const acknowledged = await tryView<boolean>(
    client,
    HOME_TOKEN_MEDIATOR,
    "isBridgedTokenDeployAcknowledged",
    [ethereum],
  );
  const bridged = nonZero(
    await tryView<Address>(client, HOME_TOKEN_MEDIATOR, "bridgedTokenAddress", [
      ethereum,
    ]),
  );
  const nativeToken = nonZero(
    await tryView<Address>(client, HOME_TOKEN_MEDIATOR, "nativeTokenAddress", [
      pulsechain,
    ]),
  );
  return {
    isRegisteredAsNativeToken: native ?? null,
    isBridgedTokenDeployAcknowledged: acknowledged ?? null,
    bridgedTokenAddress: bridged,
    agreesWithResolved: bridged ? isAddressEqual(bridged, pulsechain) : null,
    nativeTokenAddress: nativeToken,
    nativeAgreesWithEthereum: nativeToken
      ? isAddressEqual(nativeToken, ethereum)
      : null,
    note: REGISTRATION_NOTE,
  };
}

async function readEthereumMediatorLimits(
  config: AppConfig,
  token: Address,
  amount?: bigint,
) {
  if (!config.ethereumConfigured) return null;
  let ethClient: PublicClient;
  try {
    ethClient = await getVerifiedEthereumClient(config);
  } catch {
    return null;
  }
  const mediator = ETHEREUM_TOKEN_MEDIATOR;
  const daily = await tryView<bigint>(ethClient, mediator, "dailyLimit", [token]);
  const execution = await tryView<bigint>(
    ethClient,
    mediator,
    "executionDailyLimit",
    [token],
  );
  const min = await tryView<bigint>(ethClient, mediator, "minPerTx", [token]);
  const max = await tryView<bigint>(ethClient, mediator, "maxPerTx", [token]);
  const executionMax = await tryView<bigint>(
    ethClient,
    mediator,
    "executionMaxPerTx",
    [token],
  );
  const maxAvailable = await tryView<bigint>(
    ethClient,
    mediator,
    "maxAvailablePerTx",
    [token],
  );
  const requestGas = await tryView<bigint>(ethClient, mediator, "requestGasLimit");
  const tokenGas = await tryView<bigint>(ethClient, mediator, "requestGasLimit", [
    token,
  ]);
  const shift = await tryView<bigint>(ethClient, mediator, "decimalShift", [token]);
  const registered = await tryView<boolean>(
    ethClient,
    mediator,
    "isTokenRegistered",
    [token],
  );
  const acknowledged = await tryView<boolean>(
    ethClient,
    mediator,
    "isBridgedTokenDeployAcknowledged",
    [token],
  );
  let spent = await tryView<bigint>(ethClient, mediator, "totalSpentPerDay", [token]);
  let executed = await tryView<bigint>(ethClient, mediator, "totalExecutedPerDay", [
    token,
  ]);
  const day = await tryView<bigint>(ethClient, mediator, "getCurrentDay");
  if (spent === undefined && day !== undefined) {
    spent = await tryView<bigint>(ethClient, mediator, "totalSpentPerDay", [token, day]);
  }
  if (executed === undefined && day !== undefined) {
    executed = await tryView<bigint>(ethClient, mediator, "totalExecutedPerDay", [
      token,
      day,
    ]);
  }
  const within =
    amount === undefined
      ? undefined
      : await tryView<boolean>(ethClient, mediator, "withinLimit", [token, amount]);
  const withinExecution =
    amount === undefined
      ? undefined
      : await tryView<boolean>(ethClient, mediator, "withinExecutionLimit", [
          token,
          amount,
        ]);
  const bridged = nonZero(
    await tryView<Address>(ethClient, mediator, "bridgedTokenAddress", [token]),
  );
  const native = await tryView<boolean>(
    ethClient,
    mediator,
    "isRegisteredAsNativeToken",
    [token],
  );
  const recentDays = await readRecentDayCounters(ethClient, mediator, token, day);
  return {
    mediator,
    token,
    dailyLimit: daily?.toString() ?? null,
    executionDailyLimit: execution?.toString() ?? null,
    minPerTx: min?.toString() ?? null,
    maxPerTx: max?.toString() ?? null,
    executionMaxPerTx: executionMax?.toString() ?? null,
    maxAvailablePerTx: maxAvailable?.toString() ?? null,
    decimalShift: shift?.toString() ?? null,
    isTokenRegistered: registered ?? null,
    isBridgedTokenDeployAcknowledged: acknowledged ?? null,
    totalSpentPerDay: spent?.toString() ?? null,
    totalExecutedPerDay: executed?.toString() ?? null,
    currentDay: day?.toString() ?? null,
    recentDays,
    checkedAmount: amount?.toString() ?? null,
    withinLimit: within ?? null,
    withinExecutionLimit: withinExecution ?? null,
    dailyRemaining: remaining(daily, spent),
    executionRemaining: remaining(execution, executed),
    requestGasLimit: requestGas?.toString() ?? null,
    tokenRequestGasLimit: tokenGas?.toString() ?? null,
    bridgedTokenAddress: bridged,
    isRegisteredAsNativeToken: native ?? null,
    note: ETHEREUM_MEDIATOR_LIMITS_NOTE,
  };
}

export async function bridgedTokenLookup(
  config: AppConfig,
  address: string,
  amount?: string,
) {
  let checkedAmount: bigint | undefined;
  if (amount !== undefined) {
    if (!/^\d+$/.test(amount)) {
      throw new AppError(
        "amount must be an integer string of token base units. It is a view check only and is not sent.",
        "VALIDATION_ERROR",
      );
    }
    checkedAmount = BigInt(amount);
  }
  const query = getAddress(address);
  const catalog = catalogFor(query);
  const client = getPublicClient(config);
  let onChainError: string | undefined;
  let foreign: Address | null = null;
  let home: Address | null = null;
  try {
    const foreignRes = await tryViewResult<Address>(
      client,
      HOME_TOKEN_MEDIATOR,
      "foreignTokenAddress",
      [query],
    );
    const homeRes = await tryViewResult<Address>(
      client,
      HOME_TOKEN_MEDIATOR,
      "homeTokenAddress",
      [query],
    );
    if (!foreignRes.ok && !homeRes.ok) {
      onChainError = foreignRes.error;
    }
    foreign = foreignRes.ok ? nonZero(foreignRes.value) : null;
    home = homeRes.ok ? nonZero(homeRes.value) : null;
  } catch (err) {
    onChainError = shortError(err);
  }

  let ethereum: Address | null = null;
  let pulsechain: Address | null = null;
  let queriedRole: "ethereum_original" | "pulsechain_bridged" | null = null;
  let source: "home_mediator" | "catalog" | "none" = "none";
  let ambiguous = false;
  if (foreign && home) {
    ambiguous = true;
  } else if (foreign) {
    pulsechain = query;
    ethereum = foreign;
    queriedRole = "pulsechain_bridged";
    source = "home_mediator";
  } else if (home) {
    ethereum = query;
    pulsechain = home;
    queriedRole = "ethereum_original";
    source = "home_mediator";
  }

  if (!ethereum && !pulsechain && catalog && !ambiguous) {
    ethereum = catalog.ethereum;
    pulsechain = catalog.pulsechain;
    queriedRole = isAddressEqual(query, catalog.pulsechain)
      ? "pulsechain_bridged"
      : "ethereum_original";
    source = "catalog";
  }

  const matched = ethereum ? catalogFor(ethereum) ?? catalog : catalog;
  const catalogAgrees =
    source === "home_mediator" && matched && pulsechain
      ? isAddressEqual(matched.pulsechain, pulsechain) &&
        isAddressEqual(matched.ethereum, ethereum as Address)
      : source === "catalog"
        ? true
        : null;

  const limits =
    ethereum && !ambiguous && !onChainError
      ? await readLimits(client, ethereum, checkedAmount)
      : null;
  const fees =
    ethereum && !ambiguous && !onChainError
      ? await readTokenFees(client, ethereum, checkedAmount)
      : null;
  const bridgedSupply =
    pulsechain && !ambiguous && !onChainError
      ? ((await tryView<bigint>(client, pulsechain, "totalSupply"))?.toString() ??
        null)
      : null;
  const pulseMediatorBalance =
    ethereum && !ambiguous && !onChainError
      ? await readAccountedMediatorBalance(client, HOME_TOKEN_MEDIATOR, ethereum)
      : null;
  const ethereumMediatorBalance =
    ethereum && !ambiguous && !onChainError
      ? await readEthereumMediatorBalance(config, ethereum)
      : null;
  const registration =
    ethereum && pulsechain && !ambiguous && !onChainError
      ? await readRegistration(client, ethereum, pulsechain)
      : null;
  const ethereumMediatorLimits =
    ethereum && !ambiguous
      ? await readEthereumMediatorLimits(config, ethereum, checkedAmount)
      : null;
  const bridgedLockedBalance =
    pulsechain && !ambiguous && !onChainError
      ? await readBridgedLockedBalance(client, pulsechain)
      : null;
  const bridgedContract =
    pulsechain && !ambiguous && !onChainError
      ? await readBridgedTokenContract(client, pulsechain)
      : null;
  const forkLockedBalance =
    ethereum && !ambiguous && !onChainError
      ? await readForkLockedBalance(client, ethereum)
      : null;
  const ethereumMediatorAccounted =
    ethereum && !ambiguous && !onChainError
      ? await readEthereumAccountedBalance(config, ethereum)
      : null;
  const tokenForViews = ethereum && !ambiguous && !onChainError ? ethereum : null;
  const forwarding = {
    pulsechain: tokenForViews
      ? await readForwardingLane(client, HOME_TOKEN_MEDIATOR, tokenForViews)
      : null,
    ethereum: null as Awaited<ReturnType<typeof readForwardingLane>>,
  };
  const interest = {
    pulsechain: tokenForViews
      ? await readInterestState(client, HOME_TOKEN_MEDIATOR, tokenForViews)
      : null,
    ethereum: null as Awaited<ReturnType<typeof readInterestState>>,
  };
  const gasCeilings = {
    pulsechain: tokenForViews
      ? await readGasCeilings(client, HOME_TOKEN_MEDIATOR, tokenForViews)
      : null,
    ethereum: null as Awaited<ReturnType<typeof readGasCeilings>>,
  };
  if (tokenForViews && config.ethereumConfigured) {
    try {
      const ethClient = await getVerifiedEthereumClient(config);
      forwarding.ethereum = await readForwardingLane(
        ethClient,
        ETHEREUM_TOKEN_MEDIATOR,
        tokenForViews,
      );
      interest.ethereum = await readInterestState(
        ethClient,
        ETHEREUM_TOKEN_MEDIATOR,
        tokenForViews,
      );
      gasCeilings.ethereum = await readGasCeilings(
        ethClient,
        ETHEREUM_TOKEN_MEDIATOR,
        tokenForViews,
      );
    } catch {
      forwarding.ethereum = null;
      interest.ethereum = null;
      gasCeilings.ethereum = null;
    }
  }

  const phex =
    ethereum !== null && isAddressEqual(ethereum, getAddress(HEX_ADDRESS));
  const note = !ethereum || !pulsechain
    ? ambiguous
      ? "Home mediator returned both homeTokenAddress and foreignTokenAddress. No counterpart was chosen."
      : "No OmniBridge mapping on the PulseChain home mediator and no curated eWETH, eDAI, eUSDC, eUSDT, eWBTC, or eHEX pair."
    : phex
      ? "The Ethereum HEX address is pHEX on PulseChain (preferred HEX). eHEX is the bridged token at the other address."
      : matched
        ? `The Ethereum address also exists on PulseChain as the state-fork copy. ${matched.label} is the bridged token at the other address.`
        : "Counterpart resolved from the PulseChain home mediator. It is not in the curated e* map.";

  return {
    researchOnly: true as const,
    signing: false as const,
    relay: false as const,
    label: ethereum && pulsechain && !ambiguous ? BRIDGE_LABEL : null,
    officialUrl: OMNIBRIDGE_URL,
    query,
    found: Boolean(ethereum && pulsechain && !ambiguous),
    source,
    queriedRole,
    symbol: matched?.label ?? null,
    ethereum: ethereum ? { chainId: 1, address: ethereum } : null,
    pulsechain: pulsechain
      ? { chainId: 369, address: pulsechain }
      : null,
    catalogAgrees,
    onChainError: onChainError ?? null,
    note,
    phexException: phex,
    identity: bridgeIdentity({
      query,
      ethereum,
      pulsechain,
      found: Boolean(ethereum && pulsechain && !ambiguous),
      ambiguous,
      bridgedLabel: matched?.label ?? null,
    }),
    limits,
    fees,
    registration,
    bridgedSupply,
    pulseMediatorBalance,
    bridgedLockedBalance,
    bridgedContract,
    forkLockedBalance,
    mappingProbe: {
      homeTokenAddress: home,
      foreignTokenAddress: foreign,
      note: "Raw home mediator views for the query address. Zeros are null. This does not choose a counterpart when both views are set. The same-address state-fork copy is not the bridged e* token. pHEX remains the preferred HEX exception.",
    },
    ethereumMediatorBalance,
    ethereumMediatorAccounted,
    ethereumMediatorLimits,
    forwarding,
    interest,
    gasCeilings,
    ethereumRpc: config.ethereumConfigured
      ? {
          configured: true,
          used: ethereumMediatorBalance !== null,
          message: ethereumMediatorBalance
            ? "The counterpart is still read from the PulseChain home mediator. " +
              "balanceOf the Ethereum token mediator is a separate view and is not the PulseChain e* balance."
            : "The counterpart is read from the PulseChain home mediator. " +
              "The Ethereum mediator bridgedTokenAddress is not the PulseChain e* token, so it is not used.",
        }
      : {
          configured: false,
          used: false,
          message: ETHEREUM_RPC_NOT_CONFIGURED,
        },
  };
}

async function readForkLockedBalance(client: PublicClient, token: Address) {
  const balance = await tryView<bigint>(client, token, "balanceOf", [
    HOME_TOKEN_MEDIATOR,
  ]);
  return {
    mediator: HOME_TOKEN_MEDIATOR,
    token,
    balance: balance?.toString() ?? null,
    note: "ERC-20 balanceOf the PulseChain home mediator on the same-address state-fork token. This is not the bridged e* token, not totalSupply, not mediatorBalance, and not inflow or outflow. pHEX remains the preferred HEX exception.",
  };
}

const BRIDGED_CONTRACT_NOTE =
  "Public views on the bridged token. bridgeContract does not replace the resolved address and is not the state-fork copy. pHEX remains the preferred HEX exception. This is not a relay.";

async function readBridgedTokenContract(client: PublicClient, token: Address) {
  const bridge = nonZero(await tryView<Address>(client, token, "bridgeContract"));
  const version = await tryView<string>(client, token, "version");
  const interfaces = await tryView<readonly [bigint, bigint, bigint]>(
    client,
    token,
    "getTokenInterfacesVersion",
  );
  const minting = await tryView<boolean>(client, token, "mintingFinished");
  const versionText =
    typeof version === "string" && version.trim() !== "" ? version : null;
  return {
    token,
    bridgeContract: bridge,
    agreesWithHomeMediator: bridge
      ? isAddressEqual(bridge, HOME_TOKEN_MEDIATOR)
      : null,
    version: versionText,
    interfacesVersion: formatBridgeVersion(interfaces),
    mintingFinished: minting ?? null,
    note: BRIDGED_CONTRACT_NOTE,
  };
}

async function readBridgedLockedBalance(client: PublicClient, token: Address) {
  const balance = await tryView<bigint>(client, token, "balanceOf", [
    HOME_TOKEN_MEDIATOR,
  ]);
  return {
    mediator: HOME_TOKEN_MEDIATOR,
    token,
    balance: balance?.toString() ?? null,
    note: "ERC-20 balanceOf the PulseChain home mediator on the bridged token. This is not totalSupply, not mediatorBalance, and not inflow or outflow.",
  };
}

async function readEthereumAccountedBalance(config: AppConfig, token: Address) {
  if (!config.ethereumConfigured) return null;
  try {
    const ethClient = await getVerifiedEthereumClient(config);
    return readAccountedMediatorBalance(ethClient, ETHEREUM_TOKEN_MEDIATOR, token);
  } catch {
    return null;
  }
}

async function readAccountedMediatorBalance(
  client: PublicClient,
  mediator: Address,
  token: Address,
) {
  const balance = await tryView<bigint>(client, mediator, "mediatorBalance", [
    token,
  ]);
  return {
    mediator,
    token,
    balance: balance?.toString() ?? null,
    note: "mediatorBalance of the Ethereum original on this token mediator. This is the contract's accounted figure, not ERC-20 balanceOf, not bridged totalSupply, and not inflow or outflow.",
  };
}

async function readEthereumMediatorBalance(config: AppConfig, token: Address) {
  const mediator = OMNIBRIDGE_MEDIATORS[0].address;
  if (!config.ethereumConfigured) return null;
  try {
    const ethClient = await getVerifiedEthereumClient(config);
    const balance = await tryView<bigint>(ethClient, token, "balanceOf", [
      mediator,
    ]);
    return {
      mediator,
      token,
      balance: balance?.toString() ?? null,
      note: "ERC-20 balanceOf the Ethereum token mediator for the Ethereum original. This is not the PulseChain e* balance and not a relay.",
    };
  } catch (err) {
    return {
      mediator,
      token,
      balance: null,
      note: shortError(err),
    };
  }
}

/**
 * Point-in-time balances for the curated e* map.
 * Ethereum side is balanceOf the Ethereum token mediator.
 * PulseChain side is totalSupply of the bridged token.
 * Neither figure is inflow, outflow, or a transaction.
 */
export async function curatedBridgeBalances(config: AppConfig) {
  const base = {
    chain: "ethereum" as const,
    chainId: 1 as const,
    researchOnly: true as const,
    signing: false as const,
    relay: false as const,
    officialUrl: OMNIBRIDGE_URL,
    mediator: ETHEREUM_TOKEN_MEDIATOR,
    inflow_usd: null,
    outflow_usd: null,
    net_flow_usd: null,
    daily: [] as const,
    method:
      "ERC-20 balanceOf(Ethereum token mediator), mediatorBalance on both token mediators, and totalSupply(PulseChain bridged token)",
    limitations: [
      "Point-in-time balances only. Daily inflow and outflow are not available from these views.",
      "mediatorBalance is the contract's accounted figure. It is not ERC-20 balanceOf and not bridged totalSupply.",
      "The Ethereum mediator bridgedTokenAddress is not the PulseChain e* token and is not used.",
    ],
  };
  let ethClient: PublicClient;
  try {
    ethClient = await getVerifiedEthereumClient(config);
  } catch (err) {
    return {
      ...base,
      assets: [],
      error: shortError(err),
      confidence: "low" as const,
      note: "Ethereum RPC did not answer. No balances were invented. This is not a relay.",
    };
  }
  const pulse = getPublicClient(config);
  const assets = [];
  for (const row of BRIDGED_TOKEN_CATALOG) {
    const locked = await tryView<bigint>(ethClient, row.ethereum, "balanceOf", [
      ETHEREUM_TOKEN_MEDIATOR,
    ]);
    const accountedEth = await tryView<bigint>(
      ethClient,
      ETHEREUM_TOKEN_MEDIATOR,
      "mediatorBalance",
      [row.ethereum],
    );
    const accountedPulse = await tryView<bigint>(
      pulse,
      HOME_TOKEN_MEDIATOR,
      "mediatorBalance",
      [row.ethereum],
    );
    const supply = await tryView<bigint>(pulse, row.pulsechain, "totalSupply");
    const phex = isAddressEqual(row.ethereum, getAddress(HEX_ADDRESS));
    assets.push({
      label: row.label,
      ethereum: row.ethereum,
      pulsechainStateFork: row.ethereum,
      pulsechainBridged: row.pulsechain,
      phexException: phex,
      lockedOnEthereumMediator: locked?.toString() ?? null,
      accountedOnEthereumMediator: accountedEth?.toString() ?? null,
      accountedOnPulseMediator: accountedPulse?.toString() ?? null,
      bridgedTotalSupply: supply?.toString() ?? null,
      note: phex
        ? "Locked balance is Ethereum HEX held by the Ethereum token mediator. Accounted mediatorBalance is the contract's own figure, not inflow or outflow. On PulseChain that same address is pHEX, the preferred HEX. eHEX is the bridged token at the other address. This is not a relay."
        : "Locked balance is the Ethereum original held by the Ethereum token mediator. Accounted mediatorBalance is the contract's own figure, not inflow or outflow. The same address on PulseChain is the state-fork copy. The bridged e* token is the other address. This is not a relay.",
    });
  }
  return {
    ...base,
    assets,
    error: null,
    confidence: "medium" as const,
    note: "Research read of the curated OmniBridge pairs. pHEX remains the preferred HEX exception. e* stays the bridged token. This is not a relay.",
  };
}
