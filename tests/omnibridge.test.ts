/**
 * Research-only OmniBridge status and bridged-token lookup.
 * PulseChain RPC is enough. No signing, relay, or wallet policy changes.
 */
import { afterEach, describe, expect, it } from "vitest";
import { encodeFunctionData, encodeFunctionResult, getAddress, parseAbi } from "viem";
import { z } from "zod";
import { loadConfig } from "../src/config.js";
import {
  BRIDGED_WETH_ADDRESS,
  EHEX_ADDRESS,
  FORK_DAI_ADDRESS,
  FORK_WETH_ADDRESS,
  HEX_ADDRESS,
  WPLS_ADDRESS,
} from "../src/constants.js";
import { bridgeMessageOutcome, decodeAmbMessage } from "../src/data/ambMessage.js";
import {
  bridgedTokenLookup,
  curatedBridgeBalances,
  ETHEREUM_RPC_NOT_CONFIGURED,
  omnibridgeInfo,
  OMNIBRIDGE_MEDIATORS,
} from "../src/data/omnibridge.js";
import { setMultiRpcFetch } from "../src/data/multiRpc.js";
import { resetRpcClient } from "../src/data/rpc.js";
import { getRegisteredTools, resetToolRegistry } from "../src/tools/define.js";
import { registerAllTools } from "../src/tools/registry.js";
import { testAppConfig } from "./helpers/appConfig.js";
import { WALLET_WRITE_TOOL_NAMES } from "./helpers/toolInventory.js";

const IMPL = "0xB7DF1E00ae030e966E635ede273625240546B873";
const OWNER = "0x13A9594a2696D3c35F9D6E4Be6b332f699C57801";
const BRIDGE = "0x6ef79FD6f9f840264332884240539Ed7A2dA8b2b";
const OTHER = "0x2222222222222222222222222222222222222222";
const ZERO = "0x0000000000000000000000000000000000000000";

const VIEW_ABI = parseAbi([
  "function messageHash(bytes32) view returns (bytes32)",
  "function getFeeManagerMode() view returns (bytes4)",
  "function maxAvailablePerTx(address) view returns (uint256)",
  "function HOME_TO_FOREIGN_FEE() view returns (bytes32)",
  "function FOREIGN_TO_HOME_FEE() view returns (bytes32)",
  "function getFee(bytes32,address) view returns (uint256)",
  "function calculateFee(bytes32,address,uint256) view returns (uint256)",
  "function feeManager() view returns (address)",
  "function totalSpentPerDay(address,uint256) view returns (uint256)",
  "function totalExecutedPerDay(address,uint256) view returns (uint256)",
  "function numAffirmationsSigned(bytes32) view returns (uint256)",
  "function affirmationsSigned(bytes32) view returns (bool)",
  "function messagesSigned(bytes32) view returns (bool)",
  "function messageFixed(bytes32) view returns (bool)",
  "function transactionHash(bytes32) view returns (bytes32)",
  "function messageSender() view returns (address)",
  "function messageSourceChainId() view returns (uint256)",
  "function allowReentrantRequests() view returns (bool)",
  "function nativeTokenAddress(address) view returns (address)",
  "function requestGasLimit(address) view returns (uint256)",
  "function isRegisteredAsNativeToken(address) view returns (bool)",
  "function isBridgedTokenDeployAcknowledged(address) view returns (bool)",
  "function bridgedTokenAddress(address) view returns (address)",
  "function validatorList() view returns (address[])",
  "function getBridgeValidatorsInterfacesVersion() view returns (uint64,uint64,uint64)",
  "function decimalShift() view returns (int256)",
  "function gasLimitManager() view returns (address)",
  "function forwardingRulesManager() view returns (address)",
  "function tokenFactory() view returns (address)",
  "function rewardAddressCount() view returns (uint256)",
  "function rewardAddressList() view returns (address[])",
  "function mediator() view returns (address)",
  "function wplsContract() view returns (address)",
  "function tokenImage() view returns (address)",
  "function isAlreadyProcessed(uint256) view returns (bool)",
  "function failedMessageGasLimit(bytes32) view returns (uint256)",
  "function version() view returns (string)",
  "function getTokenInterfacesVersion() view returns (uint64,uint64,uint64)",
  "function mintingFinished() view returns (bool)",
]);

function selector(functionName: string, args: readonly unknown[] = []): string {
  return encodeFunctionData({
    abi: VIEW_ABI,
    functionName: functionName as never,
    args: args as never,
  }).slice(0, 10);
}

const ZERO_BYTES32 = `0x${"0".repeat(64)}`;

const SEL = {
  implementation: "0x5c60da1b",
  owner: "0x6fde8202",
  other: "0x871c0760",
  bridge: "0xcd596583",
  initialized: "0x392e53cd",
  mode: "0x437764df",
  home: "0xdfbe4ae0",
  foreign: "0x47ac7d6a",
  daily: "0xf3f51415",
  execution: "0x40f8dd86",
  min: "0xa4b1c243",
  max: "0x032f693f",
  registered: "0x26aa101f",
  shift: "0xc279a2f0",
  spent: "0x9b1b6107",
  executed: "0xae163e29",
  within: "0x10775238",
  withinExec: "0x3a50bc87",
  day: "0x3e6968b6",
  confirmations: "0x3f0a9f65",
  maxGas: "0xe5789d03",
  signatures: "0x8d068043",
  requestGas: "0xbe3b625b",
  feeManager: "0xdbe03a8b",
  gasPrice: "0xfe173b97",
  message: "0x490a32c6",
  failedSender: "0x4a610b04",
  executionMax: "0x16ef1913",
  validator: "0x99439089",
  deployedAt: "0x9a454b99",
  failedReceiver: "0x3f9a8e7e",
  failedDataHash: "0xe37c3289",
  signed: "0x0cbf0601",
  callStatus: "0xcb08a10c",
  messageId: "0x669f618b",
  ambOwner: "0x8da5cb5b",
  validatorCount: "0x0f43a677",
  validators: "0x35aa2e44",
  reward: "0x8cf57cb9",
  totalSupply: "0x18160ddd",
  balanceOf: "0x70a08231",
  interfaces: "0x9cb7595a",
  sourceChain: "0x1544298e",
  destChain: "0xb0750611",
  mediatorBalance: "0x194153d3",
  messageHash: selector("messageHash", [ZERO_BYTES32]),
  feeManagerMode: selector("getFeeManagerMode"),
  maxAvailable: selector("maxAvailablePerTx", [ZERO]),
  homeToForeignFee: selector("HOME_TO_FOREIGN_FEE"),
  foreignToHomeFee: selector("FOREIGN_TO_HOME_FEE"),
  getFee: selector("getFee", [ZERO_BYTES32, ZERO]),
  feeManagerFn: selector("feeManager"),
  spent2: selector("totalSpentPerDay", [ZERO, 0n]),
  executed2: selector("totalExecutedPerDay", [ZERO, 0n]),
  calculateFee: selector("calculateFee", [ZERO_BYTES32, ZERO, 0n]),
  numAffirmations: selector("numAffirmationsSigned", [ZERO_BYTES32]),
  affirmationsSigned: selector("affirmationsSigned", [ZERO_BYTES32]),
  messagesSigned: selector("messagesSigned", [ZERO_BYTES32]),
  messageFixed: selector("messageFixed", [ZERO_BYTES32]),
  transactionHash: selector("transactionHash", [ZERO_BYTES32]),
  messageSender: selector("messageSender"),
  messageSourceChainId: selector("messageSourceChainId"),
  nativeTokenAddress: selector("nativeTokenAddress", [ZERO]),
  tokenRequestGas: selector("requestGasLimit", [ZERO]),
  nativeToken: selector("isRegisteredAsNativeToken", [ZERO]),
  deployAck: selector("isBridgedTokenDeployAcknowledged", [ZERO]),
  bridgedToken: selector("bridgedTokenAddress", [ZERO]),
  validatorList: selector("validatorList"),
  validatorInterfaces: selector("getBridgeValidatorsInterfacesVersion"),
  ambShift: selector("decimalShift"),
  gasLimitManager: selector("gasLimitManager"),
  forwardingRules: selector("forwardingRulesManager"),
  tokenFactory: selector("tokenFactory"),
  reentrant: selector("allowReentrantRequests"),
  rewardCount: selector("rewardAddressCount"),
  rewardList: selector("rewardAddressList"),
  feeMediator: selector("mediator"),
  wpls: selector("wplsContract"),
  tokenImage: selector("tokenImage"),
  alreadyProcessed: selector("isAlreadyProcessed", [0n]),
  failedMessageGasLimit: selector("failedMessageGasLimit", [ZERO_BYTES32]),
  tokenVersion: selector("version"),
  tokenInterfaces: selector("getTokenInterfacesVersion"),
  mintingFinished: selector("mintingFinished"),
} as const;

const FEE_MANAGER = "0x5555555555555555555555555555555555555555";
const TOKEN_FACTORY = "0x8888888888888888888888888888888888888888";
const TOKEN_IMAGE = "0x9999999999999999999999999999999999999999";
const REWARD_LIST = Array.from({ length: 33 }, (_, i) =>
  getAddress(`0x${(i + 1).toString(16).padStart(40, "0")}`),
);
const ETH_MEDIATOR_BRIDGED = "0x3333333333333333333333333333333333333333";
const GAS_LIMIT_MANAGER = "0x6666666666666666666666666666666666666666";
const FORWARDING_RULES_MANAGER = "0x7777777777777777777777777777777777777777";
const LONG_VALIDATORS = Array.from({ length: 33 }, (_, i) =>
  getAddress(`0x${(i + 1).toString(16).padStart(40, "0")}`),
);

type MockOpts = {
  mode: MapMode;
  feeManagerContract?: "present" | "revert" | "zero";
  spentFallback?: boolean;
  registration?: boolean;
  messageViews?: boolean;
  validatorList?: boolean;
  ambDecimalShift?: boolean;
  managers?: boolean;
  executionContext?: boolean;
  reentrant?: boolean;
  /** Full AMB header with handleBridgedTokens selector and gasLimit 500000. */
  decodedMessage?: boolean;
  /** Omit calculateFee so calculatedFee stays null. */
  omitCalculateFee?: boolean;
  /** rewardAddressList on the fee manager. */
  rewards?: boolean;
  /** wplsContract on PLS mediators only. */
  wpls?: boolean;
  /** Non-zero token factory and tokenImage. */
  factoryImage?: boolean;
  /** isAlreadyProcessed result. Absent means the view reverts. */
  alreadyProcessed?: "yes" | "no";
  /** Bridged-token version, interfaces, minting, and bridgeContract. */
  bridgedMeta?: boolean;
};

const STORED_MESSAGE =
  "0x000000000000000000000000000000000000000000000000000000000000002000000000000000000000000000000000000000000000000000000000000000010100000000000000000000000000000000000000000000000000000000000000";

/** Raw AMB header used by decodeAmbMessage tests (handleBridgedTokens, gas 500000). */
const DECODED_AMB_PAYLOAD =
  `0x${"ab".repeat(32)}111111111111111111111111111111111111111122222222222222222222222222222222222222220007a120020100017101125e4cfbff` as const;

/** ABI-encoded bytes return for message(bytes32). */
const DECODED_STORED_MESSAGE = encodeFunctionResult({
  abi: parseAbi(["function message(bytes32) view returns (bytes)"]),
  functionName: "message",
  result: DECODED_AMB_PAYLOAD,
});

type MapMode = "catalog" | "disagree" | "zero";

function word(hex: string): string {
  return `0x${hex.toLowerCase().replace(/^0x/, "").padStart(64, "0")}`;
}

const HOME_TO_FOREIGN_FEE_TYPE = word("a11ce");
const FOREIGN_TO_HOME_FEE_TYPE = word("b0b");
const MESSAGE_HASH = word("abc");

function bytes4(hex: string): string {
  return `0x${hex.toLowerCase().replace(/^0x/, "").padEnd(64, "0")}`;
}

function argAddress(data: string): string {
  return `0x${data.slice(-40).toLowerCase()}`;
}

function otherSide(to: string): string {
  const hit = OMNIBRIDGE_MEDIATORS.find(
    (row) => row.address.toLowerCase() === to.toLowerCase(),
  );
  if (!hit) return ZERO;
  const pair = OMNIBRIDGE_MEDIATORS.find(
    (row) => row.chain !== hit.chain && row.role.endsWith(hit.role.split("_")[1] ?? ""),
  );
  return pair?.address ?? ZERO;
}

function callResult(to: string, data: string, opts: MockOpts): string {
  const mode = opts.mode;
  const sel = data.slice(0, 10).toLowerCase();
  const arg = argAddress(data);
  if (sel === SEL.implementation) return word(IMPL);
  if (sel === SEL.owner) return word(OWNER);
  if (sel === SEL.other) return word(otherSide(to));
  if (sel === SEL.bridge) {
    if (
      opts.bridgedMeta &&
      (to.toLowerCase() === BRIDGED_WETH_ADDRESS.toLowerCase() ||
        to.toLowerCase() === EHEX_ADDRESS.toLowerCase())
    ) {
      return word(OMNIBRIDGE_MEDIATORS[1].address);
    }
    return word(BRIDGE);
  }
  if (sel === SEL.initialized) return word("1");
  if (sel === SEL.mode) return bytes4("0xb1516c26");
  if (sel === SEL.daily) return word("3e8");
  if (sel === SEL.execution) return word("7d0");
  if (sel === SEL.min) return word("1");
  if (sel === SEL.max) return word("1f4");
  if (sel === SEL.registered) return word("1");
  if (sel === SEL.shift) return word("0");
  if (sel === SEL.spent) {
    if (opts.spentFallback) throw new Error("execution reverted");
    return word("a");
  }
  if (sel === SEL.spent2) {
    const day = BigInt(`0x${data.slice(74, 138)}`);
    if (opts.spentFallback && day === 100n) return word("1e");
    if (day === 100n) return word("a");
    if (day === 99n) return word("9");
    if (day <= 100n && day >= 93n) return word((day - 90n).toString(16));
    throw new Error(`unexpected day ${day.toString()}`);
  }
  if (sel === SEL.executed) return word("14");
  if (sel === SEL.executed2) {
    const day = BigInt(`0x${data.slice(74, 138)}`);
    if (day === 100n) return word("14");
    if (day === 99n) return word("13");
    if (day <= 100n && day >= 93n) return word((day - 80n).toString(16));
    throw new Error(`unexpected executed day ${day.toString()}`);
  }
  if (sel === SEL.within || sel === SEL.withinExec) return word("1");
  if (sel === SEL.day) return word("64");
  if (sel === SEL.confirmations) return word("c");
  if (sel === SEL.maxGas) return word("7a120");
  if (sel === SEL.signatures) return word("1");
  if (sel === SEL.requestGas) return word("30d40");
  if (sel === SEL.feeManager) {
    if (opts.feeManagerContract === "revert") throw new Error("execution reverted");
    if (opts.feeManagerContract === "zero") return word(ZERO);
    return word(OWNER);
  }
  if (sel === SEL.feeManagerFn) {
    if (opts.feeManagerContract === "revert" || opts.feeManagerContract === "zero") {
      return word(FEE_MANAGER);
    }
    throw new Error(`unexpected selector ${sel}`);
  }
  if (sel === SEL.feeManagerMode) return bytes4("0x59b267f4");
  if (sel === SEL.gasPrice) return word("3b9aca00");
  if (sel === SEL.message) {
    return opts.decodedMessage ? DECODED_STORED_MESSAGE : STORED_MESSAGE;
  }
  if (sel === SEL.messageHash) return MESSAGE_HASH;
  if (sel === SEL.maxAvailable) return word("64");
  if (sel === SEL.homeToForeignFee) return HOME_TO_FOREIGN_FEE_TYPE;
  if (sel === SEL.foreignToHomeFee) return FOREIGN_TO_HOME_FEE_TYPE;
  if (sel === SEL.getFee) {
    const feeType = `0x${data.slice(10, 74).toLowerCase()}`;
    if (feeType === HOME_TO_FOREIGN_FEE_TYPE) return word("5");
    if (feeType === FOREIGN_TO_HOME_FEE_TYPE) return word("7");
    throw new Error(`unexpected fee type ${feeType}`);
  }
  if (sel === SEL.calculateFee) {
    if (opts.omitCalculateFee) throw new Error("execution reverted");
    const feeType = `0x${data.slice(10, 74).toLowerCase()}`;
    if (feeType === HOME_TO_FOREIGN_FEE_TYPE) return word("2");
    if (feeType === FOREIGN_TO_HOME_FEE_TYPE) return word("3");
    throw new Error(`unexpected calculateFee type ${feeType}`);
  }
  if (sel === SEL.failedSender) return word(ZERO);
  if (sel === SEL.executionMax) return word("2");
  if (sel === SEL.validator) return word(OWNER);
  if (sel === SEL.deployedAt) return word("c350");
  if (sel === SEL.failedReceiver) return word(ZERO);
  if (sel === SEL.failedDataHash) return word("0");
  if (sel === SEL.signed) return word("3");
  if (sel === SEL.callStatus) return word("1");
  if (sel === SEL.messageId) return word("0");
  if (sel === SEL.ambOwner) return word(OWNER);
  if (sel === SEL.validatorCount) return word("2");
  if (sel === SEL.validators) return word(OWNER);
  if (sel === SEL.validatorList) {
    if (!opts.validatorList) throw new Error(`unexpected selector ${sel}`);
    return encodeFunctionResult({
      abi: VIEW_ABI,
      functionName: "validatorList",
      result: LONG_VALIDATORS,
    });
  }
  if (sel === SEL.validatorInterfaces) {
    if (!opts.validatorList) throw new Error(`unexpected selector ${sel}`);
    return encodeFunctionResult({
      abi: VIEW_ABI,
      functionName: "getBridgeValidatorsInterfacesVersion",
      result: [1n, 2n, 3n],
    });
  }
  if (sel === SEL.ambShift) {
    if (!opts.ambDecimalShift) throw new Error(`unexpected selector ${sel}`);
    return word("8");
  }
  if (sel === SEL.gasLimitManager) {
    if (!opts.managers) throw new Error(`unexpected selector ${sel}`);
    return word(GAS_LIMIT_MANAGER);
  }
  if (sel === SEL.forwardingRules) {
    if (!opts.managers) throw new Error(`unexpected selector ${sel}`);
    return word(FORWARDING_RULES_MANAGER);
  }
  if (sel === SEL.tokenFactory) {
    if (!opts.managers && !opts.factoryImage) throw new Error(`unexpected selector ${sel}`);
    if (opts.factoryImage) return word(TOKEN_FACTORY);
    return word(ZERO);
  }
  if (sel === SEL.tokenImage) {
    if (!opts.factoryImage) throw new Error(`unexpected selector ${sel}`);
    return word(TOKEN_IMAGE);
  }
  if (sel === SEL.rewardCount) {
    if (!opts.rewards) throw new Error(`unexpected selector ${sel}`);
    return word("21");
  }
  if (sel === SEL.rewardList) {
    if (!opts.rewards) throw new Error(`unexpected selector ${sel}`);
    return encodeFunctionResult({
      abi: VIEW_ABI,
      functionName: "rewardAddressList",
      result: REWARD_LIST,
    });
  }
  if (sel === SEL.feeMediator) {
    if (!opts.rewards) throw new Error(`unexpected selector ${sel}`);
    return word(OMNIBRIDGE_MEDIATORS[1].address);
  }
  if (sel === SEL.wpls) {
    if (!opts.wpls) throw new Error(`unexpected selector ${sel}`);
    const pls = OMNIBRIDGE_MEDIATORS.some(
      (row) =>
        row.address.toLowerCase() === to.toLowerCase() && row.role.endsWith("_pls"),
    );
    if (!pls) throw new Error(`unexpected selector ${sel}`);
    return word(WPLS_ADDRESS);
  }
  if (sel === SEL.alreadyProcessed) {
    if (!opts.alreadyProcessed) throw new Error(`unexpected selector ${sel}`);
    return word(opts.alreadyProcessed === "yes" ? "1" : "0");
  }
  if (sel === SEL.failedMessageGasLimit) {
    if (!opts.messageViews) throw new Error(`unexpected selector ${sel}`);
    return word("7a120");
  }
  if (sel === SEL.tokenVersion) {
    if (!opts.bridgedMeta) throw new Error(`unexpected selector ${sel}`);
    return encodeFunctionResult({
      abi: VIEW_ABI,
      functionName: "version",
      result: "1",
    });
  }
  if (sel === SEL.tokenInterfaces) {
    if (!opts.bridgedMeta) throw new Error(`unexpected selector ${sel}`);
    return encodeFunctionResult({
      abi: VIEW_ABI,
      functionName: "getTokenInterfacesVersion",
      result: [2n, 5n, 0n],
    });
  }
  if (sel === SEL.mintingFinished) {
    if (!opts.bridgedMeta) throw new Error(`unexpected selector ${sel}`);
    return word("0");
  }
  if (sel === SEL.reentrant) {
    if (!opts.reentrant) throw new Error(`unexpected selector ${sel}`);
    return word("0");
  }
  if (sel === SEL.numAffirmations) {
    if (!opts.messageViews) throw new Error(`unexpected selector ${sel}`);
    return word("4");
  }
  if (sel === SEL.affirmationsSigned) {
    if (!opts.messageViews) throw new Error(`unexpected selector ${sel}`);
    return word("1");
  }
  if (sel === SEL.messagesSigned) {
    if (!opts.messageViews) throw new Error(`unexpected selector ${sel}`);
    return word("0");
  }
  if (sel === SEL.messageFixed) {
    if (!opts.messageViews) throw new Error(`unexpected selector ${sel}`);
    return word("1");
  }
  if (sel === SEL.transactionHash) {
    if (!opts.messageViews) throw new Error(`unexpected selector ${sel}`);
    return word("c0ffee");
  }
  if (sel === SEL.messageSender) {
    if (!opts.executionContext) throw new Error(`unexpected selector ${sel}`);
    return word(OWNER);
  }
  if (sel === SEL.messageSourceChainId) {
    if (!opts.executionContext) throw new Error(`unexpected selector ${sel}`);
    return word("1");
  }
  if (sel === SEL.nativeTokenAddress) {
    if (!opts.registration) throw new Error(`unexpected selector ${sel}`);
    if (arg === BRIDGED_WETH_ADDRESS.toLowerCase()) return word(FORK_WETH_ADDRESS);
    if (arg === EHEX_ADDRESS.toLowerCase()) return word(HEX_ADDRESS);
    return word(ZERO);
  }
  if (sel === SEL.tokenRequestGas) return word("111");
  if (sel === SEL.nativeToken || sel === SEL.deployAck) {
    if (!opts.registration) throw new Error(`unexpected selector ${sel}`);
    return word("1");
  }
  if (sel === SEL.bridgedToken) {
    if (!opts.registration) throw new Error(`unexpected selector ${sel}`);
    if (to.toLowerCase() === OMNIBRIDGE_MEDIATORS[0].address.toLowerCase()) {
      return word(ETH_MEDIATOR_BRIDGED);
    }
    if (to.toLowerCase() === OMNIBRIDGE_MEDIATORS[1].address.toLowerCase()) {
      if (arg === FORK_WETH_ADDRESS.toLowerCase()) return word(BRIDGED_WETH_ADDRESS);
      if (arg === HEX_ADDRESS.toLowerCase()) return word(EHEX_ADDRESS);
    }
    return word(ZERO);
  }
  if (sel === SEL.reward) return word(OWNER);
  if (sel === SEL.totalSupply || sel === SEL.balanceOf) return word("64");
  if (sel === SEL.interfaces) {
    return `0x${"3".padStart(64, "0")}${"3".padStart(64, "0")}${"0".padStart(64, "0")}`;
  }
  if (sel === SEL.sourceChain) return word("171");
  if (sel === SEL.destChain) return word("1");
  if (sel === SEL.mediatorBalance) return word("37");
  if (sel === SEL.foreign) {
    if (mode === "zero") return word(ZERO);
    if (arg === BRIDGED_WETH_ADDRESS.toLowerCase()) return word(FORK_WETH_ADDRESS);
    if (arg === EHEX_ADDRESS.toLowerCase()) return word(HEX_ADDRESS);
    return word(ZERO);
  }
  if (sel === SEL.home) {
    if (mode === "zero") return word(ZERO);
    if (mode === "disagree" && arg === FORK_WETH_ADDRESS.toLowerCase()) return word(OTHER);
    if (arg === FORK_WETH_ADDRESS.toLowerCase()) return word(BRIDGED_WETH_ADDRESS);
    if (arg === HEX_ADDRESS.toLowerCase()) return word(EHEX_ADDRESS);
    return word(ZERO);
  }
  throw new Error(`unexpected selector ${sel}`);
}

function jsonRpc(id: unknown, result: string) {
  return { jsonrpc: "2.0", id, result };
}

function installFetch(opts: {
  mode?: MapMode;
  ethereum?: "ok" | "throw" | "forbidden";
  pulseThrows?: boolean;
  feeManagerContract?: MockOpts["feeManagerContract"];
  spentFallback?: boolean;
  registration?: boolean;
  messageViews?: boolean;
  validatorList?: boolean;
  ambDecimalShift?: boolean;
  managers?: boolean;
  executionContext?: boolean;
  decodedMessage?: boolean;
  omitCalculateFee?: boolean;
  rewards?: boolean;
  wpls?: boolean;
  factoryImage?: boolean;
  alreadyProcessed?: "yes" | "no";
  bridgedMeta?: boolean;
}) {
  const seen: string[] = [];
  const handler =
    (kind: "pulse" | "ethereum") =>
    async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(`${kind} ${String(input)}`);
      if (kind === "ethereum" && opts.ethereum === "throw") {
        throw new Error("ethereum rpc down");
      }
      if (kind === "pulse" && opts.pulseThrows) {
        throw new Error("pulse rpc down");
      }
      const body = JSON.parse(String(init?.body ?? "{}")) as
        | { id?: unknown; method?: string; params?: unknown[] }
        | Array<{ id?: unknown; method?: string; params?: unknown[] }>;
      const calls = Array.isArray(body) ? body : [body];
      const results = calls.map((call) => {
        if (call.method === "eth_chainId") {
          return jsonRpc(call.id, kind === "ethereum" ? "0x1" : "0x171");
        }
        if (call.method === "eth_getStorageAt") return jsonRpc(call.id, word("0"));
        if (call.method === "eth_call") {
          const tx = call.params?.[0] as { to?: string; data?: string };
          try {
            return jsonRpc(
              call.id,
              callResult(String(tx?.to), String(tx?.data), {
                mode: opts.mode ?? "catalog",
                feeManagerContract: opts.feeManagerContract,
                spentFallback: opts.spentFallback,
                registration: opts.registration,
                messageViews: opts.messageViews,
                validatorList: opts.validatorList,
                ambDecimalShift: opts.ambDecimalShift,
                managers: opts.managers,
                executionContext: opts.executionContext,
                decodedMessage: opts.decodedMessage,
                omitCalculateFee: opts.omitCalculateFee,
                rewards: opts.rewards,
                wpls: opts.wpls,
                factoryImage: opts.factoryImage,
                alreadyProcessed: opts.alreadyProcessed,
                bridgedMeta: opts.bridgedMeta,
              }),
            );
          } catch (err) {
            return {
              jsonrpc: "2.0",
              id: call.id,
              error: {
                code: 3,
                message: err instanceof Error ? err.message : "execution reverted",
              },
            };
          }
        }
        return { jsonrpc: "2.0", id: call.id, error: { message: call.method ?? "unknown" } };
      });
      const payload = Array.isArray(body) ? results : results[0];
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };
  setMultiRpcFetch(handler("pulse"));
  if (opts.ethereum !== "forbidden") {
    setMultiRpcFetch(handler("ethereum"), "ethereum");
  }
  return seen;
}

afterEach(() => {
  resetRpcClient();
  resetToolRegistry();
});

describe("omnibridge research tools", () => {
  it("decodes a public AMB header and labels outcomes without returning calldata", () => {
    const messageId = `0x${"ab".repeat(32)}`;
    const sender = "1111111111111111111111111111111111111111";
    const executor = "2222222222222222222222222222222222222222";
    const payload = `0x${messageId.slice(2)}${sender}${executor}0007a120020100017101125e4cfbff`;
    const decoded = decodeAmbMessage(payload as `0x${string}`);
    expect(decoded?.gasLimit).toBe("500000");
    expect(decoded?.sourceChainId).toBe("369");
    expect(decoded?.destinationChainId).toBe("1");
    expect(decoded?.dataType).toBe(0);
    expect(decoded?.dataSelector).toBe("0x125e4cfb");
    expect(decoded?.dataByteLength).toBe(5);
    expect(decoded?.messageId).toBe(messageId);
    expect(JSON.stringify(decoded)).not.toMatch(/125e4cfbff/);
    expect(decodeAmbMessage("0x01")).toBeNull();
    expect(
      bridgeMessageOutcome({
        status: "not_stored",
        executed: null,
        transactionHash: null,
        messageFixed: true,
      }),
    ).toBe("settled");
    expect(
      bridgeMessageOutcome({
        status: "stored",
        executed: false,
        transactionHash: null,
        messageFixed: null,
      }),
    ).toBe("pending");
  });
  it("reads PulseChain mediators and skips Ethereum when it is not configured", async () => {
    const seen = installFetch({ ethereum: "forbidden" });
    const info = await omnibridgeInfo(loadConfig({}));
    expect(info.researchOnly).toBe(true);
    expect(info.signing).toBe(false);
    expect(info.relay).toBe(false);
    expect(info.officialUrl).toBe("https://bridge.pulsechain.com");
    expect(info.note).toMatch(/bridge\.pulsechain\.com/);
    expect(info.ethereumRpcConfigured).toBe(false);
    const ehex = info.knownPairs.find((row) => row.label === "eHEX");
    expect(ehex?.phexException).toBe(true);
    expect(ehex?.pulsechainStateFork.address).toBe(HEX_ADDRESS);
    expect(ehex?.pulsechainBridged.address).toBe(EHEX_ADDRESS);
    expect(ehex?.ethereum.address).toBe(HEX_ADDRESS);
    expect(info.identityRules).toMatch(/pHEX/);
    expect(info.knownPairs.map((row) => row.label)).toEqual([
      "eWETH",
      "eDAI",
      "eUSDC",
      "eUSDT",
      "eWBTC",
      "eHEX",
    ]);
    expect(info.serverChainId).toBe(369);
    expect(info.mediators.map((row) => row.address)).toEqual(
      OMNIBRIDGE_MEDIATORS.map((row) => row.address),
    );
    const pulse = info.mediators.filter((row) => row.chain === "pulsechain");
    expect(pulse).toHaveLength(2);
    for (const row of pulse) {
      expect(row.live).toBe(true);
      expect(row.official).toBe(true);
      expect(row.proxy).toBe(true);
      expect(row.proxyKind).toBe("upgradeable implementation()");
      expect(row.eip1967Proxy).toBe(false);
      expect(row.implementation).toBe(IMPL);
      expect(row.bridgeContract).toBe(BRIDGE);
      expect(row.initialized).toBe(true);
      expect(row.bridgeMode).toBe("0xb1516c26");
      expect(row.feeManagerMode).toBe("0x59b267f4");
      expect(row.mediatorContractOnOtherSide?.toLowerCase()).not.toBe(
        row.address.toLowerCase(),
      );
    }
    const token = pulse.find((row) => row.role === "pulsechain_token");
    expect(token?.mediatorContractOnOtherSide).toBe(OMNIBRIDGE_MEDIATORS[0].address);
    expect(token?.kindNote).toMatch(/pHEX/);
    expect(token?.amb?.requiredBlockConfirmations).toBe("12");
    expect(token?.amb?.maxGasPerTx).toBe("500000");
    expect(token?.amb?.requiredSignatures).toBe("1");
    expect(token?.amb?.gasPrice).toBe("1000000000");
    expect(token?.amb?.validatorContract).toBe(OWNER);
    expect(token?.amb?.deployedAtBlock).toBe("50000");
    expect(token?.amb?.owner).toBe(OWNER);
    expect(token?.amb?.activeMessageId).toBeNull();
    expect(token?.amb?.validators?.count).toBe("2");
    expect(token?.amb?.validators?.addresses).toEqual([OWNER, OWNER]);
    expect(token?.amb?.validators?.truncated).toBe(false);
    expect(token?.amb?.validators?.note).toMatch(/not a relay/i);
    expect(token?.amb?.sourceChainId).toBe("369");
    expect(token?.amb?.destinationChainId).toBe("1");
    expect(token?.bridgeInterfacesVersion).toBe("3.3.0");
    expect(token?.requestGasLimit).toBe("200000");
    expect(token?.feeManager).toBe(OWNER);
    expect(token?.feeManagerMode).toBe("0x59b267f4");
    expect(token?.feeManagerReward).toBe(OWNER);
    expect(token?.feeManagerOwner).toBe(OWNER);
    expect(token?.owner).toBe(OWNER);
    expect(token?.upgradeabilityOwner).toBe(OWNER);
    expect(token?.gasLimitManager).toBeNull();
    expect(token?.forwardingRulesManager).toBeNull();
    expect(token?.forwardingRulesManagerOwner).toBeNull();
    expect(token?.tokenFactory).toBeNull();
    expect(token?.tokenFactoryOwner).toBeNull();
    expect(token?.tokenFactoryImage).toBeNull();
    expect(token?.wplsContract).toBeNull();
    expect(token?.defaultLimits).toEqual({
      dailyLimit: "1000",
      executionDailyLimit: "2000",
      minPerTx: "1",
      maxPerTx: "500",
      executionMaxPerTx: "2",
      note: expect.stringMatching(/address\(0\)/),
    });
    expect(token?.defaultLimits?.note).toMatch(/not a token/);
    expect(token?.feeManagerRewards).toEqual({
      count: null,
      addresses: [],
      truncated: false,
      mediator: null,
      note: expect.stringMatching(/rewardAddressList/),
    });
    expect(token?.amb?.allowReentrantRequests).toBeNull();
    expect(token?.amb?.bridgeMode).toBe("0xb1516c26");
    expect(token?.amb?.bridgeInterfacesVersion).toBe("3.3.0");
    expect(token?.amb?.decimalShift).toBeNull();
    expect(token?.amb?.messageSender).toBeNull();
    expect(token?.amb?.messageSourceChainId).toBeNull();
    expect(token?.amb?.validators?.owner).toBe(OWNER);
    expect(token?.amb?.validators?.interfacesVersion).toBeNull();
    expect(token?.amb?.note).toMatch(/Not a relay/);
    expect(info.messages).toBeNull();
    const pls = pulse.find((row) => row.role === "pulsechain_pls");
    expect(pls?.kindNote).toMatch(/not an e\*/);
    const eth = info.mediators.filter((row) => row.chain === "ethereum");
    expect(eth).toHaveLength(2);
    for (const row of eth) {
      expect(row.live).toBe(false);
      expect(row.unavailableReason).toBe(ETHEREUM_RPC_NOT_CONFIGURED);
      expect(row.feeManagerMode).toBeUndefined();
    }
    expect(seen.some((url) => url.startsWith("ethereum"))).toBe(false);
    expect(JSON.stringify(info)).not.toMatch(/apikey|private key|mnemonic/i);
  });

  it("reads Ethereum mediators only when ETHEREUM_RPC_URL is set", async () => {
    installFetch({ ethereum: "ok" });
    const info = await omnibridgeInfo(
      loadConfig({ ETHEREUM_RPC_URL: "https://eth.example.test/rpc" }),
    );
    const eth = info.mediators.filter((row) => row.chain === "ethereum");
    expect(info.ethereumRpcConfigured).toBe(true);
    for (const row of eth) {
      expect(row.live).toBe(true);
      expect(row.proxy).toBe(true);
      expect(row.implementation).toBe(IMPL);
      expect(row.unavailableReason).toBeUndefined();
      expect(row.feeManagerMode).toBe("0x59b267f4");
    }
    expect(eth.find((row) => row.role === "ethereum_token")?.mediatorContractOnOtherSide).toBe(
      OMNIBRIDGE_MEDIATORS[1].address,
    );
  });

  it("keeps PulseChain mediator data when the Ethereum RPC fails", async () => {
    installFetch({ ethereum: "throw" });
    const info = await omnibridgeInfo(
      loadConfig({ ETHEREUM_RPC_URL: "https://eth.example.test/rpc" }),
    );
    expect(info.mediators.filter((row) => row.chain === "pulsechain").every((row) => row.live)).toBe(
      true,
    );
    for (const row of info.mediators.filter((row) => row.chain === "ethereum")) {
      expect(row.live).toBe(false);
      expect(row.unavailableReason).toMatch(/ethereum rpc down/);
      expect(row.unavailableReason).not.toBe(ETHEREUM_RPC_NOT_CONFIGURED);
    }
  });

  it("resolves eWETH and eHEX from the home mediator and labels the bridge", async () => {
    const seen = installFetch({ mode: "catalog", ethereum: "forbidden" });
    const cfg = loadConfig({});
    const weth = await bridgedTokenLookup(cfg, BRIDGED_WETH_ADDRESS);
    expect(weth.found).toBe(true);
    expect(weth.label).toBe("bridged via OmniBridge");
    expect(weth.source).toBe("home_mediator");
    expect(weth.symbol).toBe("eWETH");
    expect(weth.queriedRole).toBe("pulsechain_bridged");
    expect(weth.ethereum?.address).toBe(FORK_WETH_ADDRESS);
    expect(weth.pulsechain?.address).toBe(BRIDGED_WETH_ADDRESS);
    expect(weth.catalogAgrees).toBe(true);
    expect(weth.signing).toBe(false);
    expect(weth.relay).toBe(false);
    expect(weth.phexException).toBe(false);
    expect(weth.identity.classification).toBe("pulsechain_bridged");
    expect(weth.identity.pulsechainStateFork.address).toBe(FORK_WETH_ADDRESS);
    expect(weth.identity.pulsechainBridged.address).toBe(BRIDGED_WETH_ADDRESS);
    expect(weth.identity.signing).toBe(false);
    expect(weth.identity.relay).toBe(false);
    expect(weth.limits?.dailyLimit).toBe("1000");
    expect(weth.limits?.executionDailyLimit).toBe("2000");
    expect(weth.limits?.minPerTx).toBe("1");
    expect(weth.limits?.maxPerTx).toBe("500");
    expect(weth.limits?.maxAvailablePerTx).toBe("100");
    expect(weth.limits?.executionMaxPerTx).toBe("2");
    expect(weth.limits?.tokenRequestGasLimit).toBe("273");
    expect(weth.limits?.note).toMatch(
      /maxAvailablePerTx is the mediator's own view, separate from maxPerTx and from dailyRemaining/,
    );
    expect(weth.fees?.feeManager).toBe(OWNER);
    expect(weth.fees?.homeToForeign.feeType).toBe(HOME_TO_FOREIGN_FEE_TYPE);
    expect(weth.fees?.homeToForeign.fee).toBe("5");
    expect(weth.fees?.homeToForeign.calculatedFee).toBeNull();
    expect(weth.fees?.foreignToHome.feeType).toBe(FOREIGN_TO_HOME_FEE_TYPE);
    expect(weth.fees?.foreignToHome.fee).toBe("7");
    expect(weth.fees?.foreignToHome.calculatedFee).toBeNull();
    expect(weth.fees?.note).toMatch(/Not collected|not collected/);
    expect(weth.fees?.note).toMatch(/not a relay/i);
    expect(weth.fees?.note).toMatch(/not a transaction/i);
    expect(weth.limits?.recentDays).toHaveLength(8);
    expect(weth.limits?.recentDays?.[0]).toEqual({
      day: "100",
      spent: "10",
      executed: "20",
    });
    expect(weth.limits?.recentDays?.[1]).toEqual({
      day: "99",
      spent: "9",
      executed: "19",
    });
    expect(weth.limits?.note).toMatch(/recentDays/);
    expect(weth.limits?.note).toMatch(/not USD inflow/i);
    expect(weth.bridgedSupply).toBe("100");
    expect(weth.pulseMediatorBalance?.balance).toBe("55");
    expect(weth.pulseMediatorBalance?.token).toBe(FORK_WETH_ADDRESS);
    expect(weth.pulseMediatorBalance?.note).toMatch(/not inflow/i);
    expect(weth.ethereumMediatorBalance).toBeNull();
    expect(weth.limits?.isTokenRegistered).toBe(true);
    expect(weth.limits?.note).toMatch(/Not a fee quote/);
    expect(weth.limits?.decimalShift).toBe("0");
    expect(weth.limits?.totalSpentPerDay).toBe("10");
    expect(weth.limits?.totalExecutedPerDay).toBe("20");
    expect(weth.limits?.currentDay).toBe("100");
    expect(weth.limits?.checkedAmount).toBeNull();
    expect(weth.limits?.withinLimit).toBeNull();
    expect(weth.limits?.withinExecutionLimit).toBeNull();
    expect(weth.limits?.dailyRemaining).toBe("990");
    expect(weth.limits?.executionRemaining).toBe("1980");
    const limited = await bridgedTokenLookup(cfg, BRIDGED_WETH_ADDRESS, "1000");
    expect(limited.limits?.checkedAmount).toBe("1000");
    expect(limited.limits?.withinLimit).toBe(true);
    expect(limited.limits?.withinExecutionLimit).toBe(true);
    expect(limited.fees?.homeToForeign.calculatedFee).toBe("2");
    expect(limited.fees?.foreignToHome.calculatedFee).toBe("3");
    expect(limited.fees?.note).toMatch(/calculateFee|calculatedFee/);
    expect(limited.fees?.note).toMatch(/not collected/i);
    expect(limited.signing).toBe(false);
    expect(limited.relay).toBe(false);
    expect(weth.ethereumRpc.configured).toBe(false);
    expect(weth.ethereumRpc.message).toBe(ETHEREUM_RPC_NOT_CONFIGURED);
    expect(weth.researchOnly).toBe(true);
    expect(seen.some((url) => url.startsWith("ethereum"))).toBe(false);

    const hex = await bridgedTokenLookup(cfg, HEX_ADDRESS);
    expect(hex.found).toBe(true);
    expect(hex.symbol).toBe("eHEX");
    expect(hex.label).toBe("bridged via OmniBridge");
    expect(hex.pulsechain?.address).toBe(EHEX_ADDRESS);
    expect(hex.phexException).toBe(true);
    expect(hex.note).toMatch(/pHEX/);
    expect(hex.identity.classification).toBe(
      "ethereum_original_and_pulsechain_state_fork",
    );
    expect(hex.identity.phexException).toBe(true);
    expect(hex.identity.pulsechainStateFork.address).toBe(HEX_ADDRESS);
    expect(hex.identity.pulsechainBridged.address).toBe(EHEX_ADDRESS);
    expect(hex.ethereum?.address).toBe(HEX_ADDRESS);
    expect(hex.limits?.maxAvailablePerTx).toBe("100");
    expect(hex.fees?.homeToForeign.fee).toBe("5");
    expect(hex.fees?.foreignToHome.fee).toBe("7");
    expect(hex.researchOnly).toBe(true);
    expect(hex.signing).toBe(false);
    expect(hex.relay).toBe(false);
  });

  it("uses the curated e* map when the mediator has no mapping", async () => {
    installFetch({ mode: "zero", ethereum: "forbidden" });
    const dai = await bridgedTokenLookup(loadConfig({}), FORK_DAI_ADDRESS);
    expect(dai.found).toBe(true);
    expect(dai.source).toBe("catalog");
    expect(dai.symbol).toBe("eDAI");
    expect(dai.label).toBe("bridged via OmniBridge");
    expect(dai.onChainError).toBeNull();
    expect(dai.ethereum?.chainId).toBe(1);
    expect(dai.pulsechain?.chainId).toBe(369);
  });

  it("keeps the curated pair when PulseChain RPC is down", async () => {
    installFetch({ pulseThrows: true, ethereum: "forbidden" });
    const dai = await bridgedTokenLookup(
      testAppConfig({
        rpcUrl: "https://rpc.pulsechain.test",
        rpcUrls: ["https://rpc.pulsechain.test"],
      }),
      FORK_DAI_ADDRESS,
    );
    expect(dai.found).toBe(true);
    expect(dai.source).toBe("catalog");
    expect(dai.symbol).toBe("eDAI");
    expect(dai.onChainError).toMatch(/pulse rpc down/);
    expect(dai.ethereumRpc.message).toMatch(/not configured/);
  });

  it("prefers a disagreeing home-mediator address over the curated map", async () => {
    installFetch({ mode: "disagree", ethereum: "forbidden" });
    const weth = await bridgedTokenLookup(loadConfig({}), FORK_WETH_ADDRESS);
    expect(weth.source).toBe("home_mediator");
    expect(weth.pulsechain?.address.toLowerCase()).toBe(OTHER.toLowerCase());
    expect(weth.catalogAgrees).toBe(false);
    expect(weth.label).toBe("bridged via OmniBridge");
  });

  it("returns a clear miss for an unknown token", async () => {
    installFetch({ mode: "zero", ethereum: "forbidden" });
    const miss = await bridgedTokenLookup(
      loadConfig({}),
      "0x1111111111111111111111111111111111111111",
    );
    expect(miss.found).toBe(false);
    expect(miss.label).toBeNull();
    expect(miss.source).toBe("none");
    expect(miss.note).toMatch(/No OmniBridge mapping/);
    expect(miss.signing).toBe(false);
    expect(miss.identity.classification).toBe("unknown");
    expect(miss.identity.ethereumOriginal).toBeNull();
  });

  it("reads the Ethereum mediator balance only when Ethereum RPC is configured", async () => {
    installFetch({ mode: "catalog", ethereum: "ok" });
    const weth = await bridgedTokenLookup(
      loadConfig({ ETHEREUM_RPC_URL: "https://eth.example.test/rpc" }),
      BRIDGED_WETH_ADDRESS,
    );
    expect(weth.bridgedSupply).toBe("100");
    expect(weth.ethereumMediatorBalance?.balance).toBe("100");
    expect(weth.ethereumMediatorBalance?.token).toBe(FORK_WETH_ADDRESS);
    expect(weth.ethereumMediatorBalance?.note).toMatch(/not a relay/i);
    expect(weth.relay).toBe(false);
  });

  it("lists curated mediator balances without inventing flow", async () => {
    installFetch({ ethereum: "ok" });
    const stats = await curatedBridgeBalances(loadConfig({}));
    expect(stats.signing).toBe(false);
    expect(stats.relay).toBe(false);
    expect(stats.inflow_usd).toBeNull();
    expect(stats.outflow_usd).toBeNull();
    expect(stats.assets).toHaveLength(6);
    const hex = stats.assets.find((row) => row.label === "eHEX");
    expect(hex?.phexException).toBe(true);
    expect(hex?.pulsechainStateFork).toBe(HEX_ADDRESS);
    expect(hex?.pulsechainBridged).toBe(EHEX_ADDRESS);
    expect(hex?.lockedOnEthereumMediator).toBe("100");
    expect(hex?.accountedOnEthereumMediator).toBe("55");
    expect(hex?.accountedOnPulseMediator).toBe("55");
    expect(hex?.bridgedTotalSupply).toBe("100");
    expect(hex?.note).toMatch(/pHEX/);
  });

  it("does not invent mediator balances when Ethereum RPC fails", async () => {
    installFetch({ ethereum: "throw" });
    const stats = await curatedBridgeBalances(
      loadConfig({ ETHEREUM_RPC_URL: "https://eth.example.test/rpc" }),
    );
    expect(stats.assets).toEqual([]);
    expect(stats.error).toMatch(/ethereum rpc down/);
    expect(stats.inflow_usd).toBeNull();
    expect(stats.relay).toBe(false);
  });

  it("views an AMB message id without relaying it", async () => {
    installFetch({ mode: "catalog", ethereum: "forbidden" });
    const messageId = `0x${"ab".repeat(32)}`;
    const info = await omnibridgeInfo(loadConfig({}), messageId);
    const pulse = info.messages?.filter((row) => row.chain === "pulsechain") ?? [];
    const eth = info.messages?.filter((row) => row.chain === "ethereum") ?? [];
    expect(pulse).toHaveLength(1);
    expect(pulse[0]?.sharedAmbWith).toEqual(["pulsechain_token", "pulsechain_pls"]);
    expect(pulse[0]?.note).toMatch(/one bridge/i);
    expect(pulse.every((row) => row.status === "stored")).toBe(true);
    expect(pulse.every((row) => row.signaturesCollected === "3")).toBe(true);
    expect(pulse.every((row) => row.failedReceiver === null)).toBe(true);
    expect(pulse.every((row) => row.executed === true)).toBe(true);
    expect(pulse.every((row) => row.messageId === messageId)).toBe(true);
    expect(pulse.every((row) => row.messageHash === MESSAGE_HASH)).toBe(true);
    expect(pulse.every((row) => (row.storedByteLength ?? 0) > 0)).toBe(true);
    expect(pulse.every((row) => row.storedByteLength === 1)).toBe(true);
    expect(pulse.every((row) => row.outcome === "executed")).toBe(true);
    expect(pulse.every((row) => row.request?.recognized === false)).toBe(true);
    expect(pulse.every((row) => row.request?.dataSelectorName === null)).toBe(true);
    expect(pulse.every((row) => row.maxGasPerTx === "500000")).toBe(true);
    expect(pulse.every((row) => row.gasLimitWithinMax === null)).toBe(true);
    expect(
      pulse.every((row) => /does not execute, relay, or retry/.test(row.note)),
    ).toBe(true);
    expect(eth).toHaveLength(2);
    expect(eth.every((row) => row.status === "unavailable")).toBe(true);
    expect(eth.every((row) => row.outcome === "unavailable")).toBe(true);
    expect(eth.every((row) => row.request === null)).toBe(true);
    expect(eth.every((row) => row.messageHash === null)).toBe(true);
    expect(eth.every((row) => row.storedByteLength === null)).toBe(true);
    expect(info.relay).toBe(false);
    expect(info.signing).toBe(false);
    await expect(omnibridgeInfo(loadConfig({}), "0x1234")).rejects.toThrow(/messageId/);
  });

  it("reads getFee from feeManager() when feeManagerContract is absent", async () => {
    installFetch({ ethereum: "forbidden", feeManagerContract: "revert" });
    const info = await omnibridgeInfo(loadConfig({}));
    const token = info.mediators.find((row) => row.role === "pulsechain_token");
    expect(token?.feeManager).toBe(getAddress(FEE_MANAGER));
    expect(token?.feeManagerMode).toBe("0x59b267f4");
    expect(token?.feeManagerReward).toBe(OWNER);
    expect(token?.feeManagerOwner).toBe(OWNER);
    const weth = await bridgedTokenLookup(loadConfig({}), BRIDGED_WETH_ADDRESS);
    expect(weth.fees?.feeManager).toBe(getAddress(FEE_MANAGER));
    expect(weth.fees?.homeToForeign.fee).toBe("5");
    expect(weth.fees?.foreignToHome.fee).toBe("7");
    expect(weth.pulsechain?.address).toBe(BRIDGED_WETH_ADDRESS);
    expect(JSON.stringify(weth)).not.toMatch(/apikey/i);
    expect(JSON.stringify(weth)).not.toMatch(/private key/i);

    installFetch({ ethereum: "forbidden", feeManagerContract: "zero" });
    const zeroed = await bridgedTokenLookup(loadConfig({}), BRIDGED_WETH_ADDRESS);
    expect(zeroed.fees?.feeManager).toBe(getAddress(FEE_MANAGER));
    expect(zeroed.fees?.homeToForeign.fee).toBe("5");
    expect(zeroed.fees?.foreignToHome.fee).toBe("7");
    expect(zeroed.pulsechain?.address).toBe(BRIDGED_WETH_ADDRESS);
  });

  it("uses the 2-arg spent view with the current day when the 1-arg view is absent", async () => {
    installFetch({ ethereum: "forbidden", spentFallback: true });
    const weth = await bridgedTokenLookup(loadConfig({}), BRIDGED_WETH_ADDRESS);
    expect(weth.limits?.currentDay).toBe("100");
    expect(weth.limits?.totalSpentPerDay).toBe("30");
    expect(weth.limits?.dailyRemaining).toBe("970");
    expect(weth.limits?.totalExecutedPerDay).toBe("20");
    expect(weth.limits?.executionRemaining).toBe("1980");
    expect(weth.pulsechain?.address).toBe(BRIDGED_WETH_ADDRESS);
    expect(weth.ethereumMediatorLimits).toBeNull();
  });

  it("keeps the resolved PulseChain address when registration and the Ethereum mediator disagree", async () => {
    installFetch({ mode: "catalog", ethereum: "forbidden", registration: true });
    const cfg = loadConfig({});
    const weth = await bridgedTokenLookup(cfg, BRIDGED_WETH_ADDRESS);
    expect(weth.pulsechain?.address).toBe(BRIDGED_WETH_ADDRESS);
    expect(weth.ethereum?.address).toBe(FORK_WETH_ADDRESS);
    expect(weth.registration?.bridgedTokenAddress).toBe(BRIDGED_WETH_ADDRESS);
    expect(weth.registration?.agreesWithResolved).toBe(true);
    expect(weth.registration?.nativeTokenAddress).toBe(FORK_WETH_ADDRESS);
    expect(weth.registration?.nativeAgreesWithEthereum).toBe(true);
    expect(weth.registration?.isRegisteredAsNativeToken).toBe(true);
    expect(weth.registration?.isBridgedTokenDeployAcknowledged).toBe(true);
    expect(weth.registration?.note).toMatch(/does not replace/);
    expect(weth.registration?.note).toMatch(/pHEX/);
    expect(weth.registration?.note).toMatch(/state-fork/);
    expect(weth.ethereumMediatorLimits).toBeNull();
    expect(weth.identity.pulsechainStateFork.address).toBe(FORK_WETH_ADDRESS);
    expect(weth.identity.pulsechainBridged.address).toBe(BRIDGED_WETH_ADDRESS);

    const hex = await bridgedTokenLookup(cfg, HEX_ADDRESS);
    expect(hex.phexException).toBe(true);
    expect(hex.pulsechain?.address).toBe(EHEX_ADDRESS);
    expect(hex.identity.pulsechainStateFork.address).toBe(HEX_ADDRESS);
    expect(hex.registration?.bridgedTokenAddress).toBe(EHEX_ADDRESS);
    expect(hex.registration?.agreesWithResolved).toBe(true);
    expect(hex.registration?.nativeTokenAddress).toBe(HEX_ADDRESS);
    expect(hex.registration?.nativeAgreesWithEthereum).toBe(true);
    expect(hex.note).toMatch(/pHEX/);

    installFetch({ mode: "catalog", ethereum: "ok", registration: true });
    const withEth = await bridgedTokenLookup(
      loadConfig({ ETHEREUM_RPC_URL: "https://eth.example.test/rpc" }),
      BRIDGED_WETH_ADDRESS,
    );
    expect(withEth.pulsechain?.address).toBe(BRIDGED_WETH_ADDRESS);
    expect(withEth.registration?.bridgedTokenAddress).toBe(BRIDGED_WETH_ADDRESS);
    expect(withEth.ethereumMediatorLimits?.bridgedTokenAddress).toBe(
      getAddress(ETH_MEDIATOR_BRIDGED),
    );
    expect(withEth.ethereumMediatorLimits?.bridgedTokenAddress).not.toBe(
      withEth.pulsechain?.address,
    );
    expect(withEth.ethereumMediatorLimits?.note).toMatch(/not the PulseChain e\*/);
    expect(withEth.ethereumMediatorLimits?.note).toMatch(/not used as the counterpart/);
    expect(withEth.ethereumMediatorLimits?.isRegisteredAsNativeToken).toBe(true);
    expect(withEth.ethereumMediatorLimits?.dailyLimit).toBe("1000");
    expect(withEth.ethereumMediatorLimits?.requestGasLimit).toBe("200000");
    expect(withEth.ethereumMediatorLimits?.tokenRequestGasLimit).toBe("273");
    expect(withEth.ethereumMediatorLimits?.maxAvailablePerTx).toBe("100");
    expect(withEth.ethereumMediatorLimits?.decimalShift).toBe("0");
    expect(withEth.ethereumMediatorLimits?.isTokenRegistered).toBe(true);
    expect(withEth.ethereumMediatorLimits?.isBridgedTokenDeployAcknowledged).toBe(true);
    expect(withEth.ethereumMediatorLimits?.totalSpentPerDay).toBe("10");
    expect(withEth.ethereumMediatorLimits?.currentDay).toBe("100");
    expect(withEth.ethereumMediatorLimits?.recentDays).toHaveLength(8);
    expect(withEth.ethereumMediatorLimits?.recentDays?.[0]?.day).toBe("100");
    expect(withEth.ethereumMediatorLimits?.note).toMatch(/recentDays/);
    expect(withEth.ethereumMediatorLimits?.dailyRemaining).toBe("990");
    expect(withEth.ethereumMediatorLimits?.withinLimit).toBeNull();
    expect(withEth.bridgedLockedBalance?.balance).toBe("100");
    expect(withEth.bridgedLockedBalance?.note).toMatch(/not totalSupply/);
    expect(withEth.limits?.requestGasLimit).toBe("200000");
    expect(withEth.limits?.tokenRequestGasLimit).toBe("273");
    expect(withEth.forkLockedBalance?.token).toBe(FORK_WETH_ADDRESS);
    expect(withEth.forkLockedBalance?.balance).toBe("100");
    expect(withEth.forkLockedBalance?.note).toMatch(/not the bridged e\*/);
    expect(withEth.forkLockedBalance?.note).toMatch(/pHEX/);
    expect(withEth.mappingProbe.foreignTokenAddress).toBe(FORK_WETH_ADDRESS);
    expect(withEth.mappingProbe.homeTokenAddress).toBeNull();
    expect(withEth.mappingProbe.note).toMatch(/does not choose a counterpart/);
    expect(withEth.ethereumMediatorAccounted?.balance).toBe("55");
    expect(withEth.ethereumMediatorAccounted?.note).toMatch(/not ERC-20 balanceOf/);
    expect(withEth.ethereumMediatorAccounted?.note).toMatch(/not inflow/);
    const json = JSON.stringify(withEth);
    expect(json).not.toMatch(/apikey/i);
    expect(json).not.toMatch(/private key/i);
    expect(json).not.toMatch(/0x[a-fA-F0-9]{130}(?![a-fA-F0-9])/);

    resetRpcClient();
    installFetch({ mode: "catalog", ethereum: "throw", registration: true });
    const failedEth = await bridgedTokenLookup(
      loadConfig({ ETHEREUM_RPC_URL: "https://eth.example.test/rpc" }),
      BRIDGED_WETH_ADDRESS,
    );
    expect(failedEth.found).toBe(true);
    expect(failedEth.pulsechain?.address).toBe(BRIDGED_WETH_ADDRESS);
    expect(failedEth.ethereumMediatorLimits).toBeNull();
  });

  it("reports affirmation and messageFixed views, null when the mock omits them", async () => {
    const messageId = `0x${"ab".repeat(32)}`;
    installFetch({ ethereum: "forbidden" });
    const missing = await omnibridgeInfo(loadConfig({}), messageId);
    const pulseMissing = missing.messages?.filter((row) => row.chain === "pulsechain") ?? [];
    const ethMissing = missing.messages?.filter((row) => row.chain === "ethereum") ?? [];
    expect(pulseMissing).toHaveLength(1);
    expect(ethMissing.length).toBeGreaterThan(0);
    expect(ethMissing.every((row) => row.status === "unavailable")).toBe(true);
    for (const row of [...pulseMissing, ...ethMissing]) {
      expect(row.numAffirmationsSigned).toBeNull();
      expect(row.affirmationsSigned).toBeNull();
      expect(row.messagesSigned).toBeNull();
      expect(row.messageFixed).toBeNull();
      expect(row.transactionHash).toBeNull();
      expect(row.failedMessageGasLimit).toBeNull();
    }
    expect(pulseMissing.every((row) => row.requiredSignatures === "1")).toBe(true);
    expect(pulseMissing.every((row) => row.messagesMeetThreshold === true)).toBe(true);
    expect(pulseMissing.every((row) => row.affirmationsMeetThreshold === null)).toBe(true);
    expect(pulseMissing.every((row) => row.alreadyProcessed === null)).toBe(true);
    expect(ethMissing.every((row) => row.requiredSignatures === null)).toBe(true);
    expect(ethMissing.every((row) => row.messagesMeetThreshold === null)).toBe(true);
    expect(JSON.stringify(pulseMissing)).not.toMatch(/0x[a-fA-F0-9]{130}/);
    expect(pulseMissing.every((row) => row.messageHash === MESSAGE_HASH)).toBe(true);
    expect(pulseMissing.every((row) => row.storedByteLength === 1)).toBe(true);
    expect(pulseMissing.every((row) => row.status === "stored")).toBe(true);

    installFetch({ ethereum: "forbidden", messageViews: true });
    const present = await omnibridgeInfo(loadConfig({}), messageId);
    const pulse = present.messages?.filter((row) => row.chain === "pulsechain") ?? [];
    const eth = present.messages?.filter((row) => row.chain === "ethereum") ?? [];
    expect(pulse).toHaveLength(1);
    expect(pulse.every((row) => row.numAffirmationsSigned === "4")).toBe(true);
    expect(pulse.every((row) => row.affirmationsSigned === true)).toBe(true);
    expect(pulse.every((row) => row.messagesSigned === false)).toBe(true);
    expect(pulse.every((row) => row.messageFixed === true)).toBe(true);
    expect(pulse.every((row) => row.transactionHash === word("c0ffee"))).toBe(true);
    expect(pulse.every((row) => row.failedMessageGasLimit === "500000")).toBe(true);
    expect(pulse.every((row) => row.requiredSignatures === "1")).toBe(true);
    expect(pulse.every((row) => row.messagesMeetThreshold === true)).toBe(true);
    expect(pulse.every((row) => row.affirmationsMeetThreshold === true)).toBe(true);
    expect(pulse.every((row) => row.status === "stored")).toBe(true);
    expect(pulse.every((row) => row.messageHash === MESSAGE_HASH)).toBe(true);
    expect(pulse.every((row) => row.storedByteLength === 1)).toBe(true);
    expect(eth.every((row) => row.status === "unavailable")).toBe(true);
    for (const row of eth) {
      expect(row.numAffirmationsSigned).toBeNull();
      expect(row.affirmationsSigned).toBeNull();
      expect(row.messagesSigned).toBeNull();
      expect(row.messageFixed).toBeNull();
      expect(row.transactionHash).toBeNull();
    }
    const json = JSON.stringify(present);
    expect(json).not.toMatch(/apikey/i);
    expect(json).not.toMatch(/private key/i);
    expect(json).not.toMatch(/0x[a-fA-F0-9]{130}(?![a-fA-F0-9])/);
  });

  it("names known AMB data selectors and compares request gas to maxGasPerTx", async () => {
    const messageId = `0x${"ab".repeat(32)}`;
    installFetch({ ethereum: "forbidden", decodedMessage: true });
    const info = await omnibridgeInfo(loadConfig({}), messageId);
    const pulse = info.messages?.filter((row) => row.chain === "pulsechain") ?? [];
    expect(pulse).toHaveLength(1);
    expect(pulse[0]?.sharedAmbWith).toEqual(["pulsechain_token", "pulsechain_pls"]);
    expect(pulse[0]?.request?.recognized).toBe(true);
    expect(pulse[0]?.request?.dataSelector).toBe("0x125e4cfb");
    expect(pulse[0]?.request?.dataSelectorName).toBe("handleBridgedTokens");
    expect(pulse[0]?.request?.gasLimit).toBe("500000");
    expect(pulse[0]?.maxGasPerTx).toBe("500000");
    expect(pulse[0]?.gasLimitWithinMax).toBe(true);
    expect(pulse[0]?.request?.note).toMatch(/Calldata is not returned/);
    expect(JSON.stringify(pulse[0])).not.toMatch(/125e4cfbff/);
    expect(JSON.stringify(info)).not.toMatch(/0x[a-fA-F0-9]{130}(?![a-fA-F0-9])/);
  });

  it("keeps calculatedFee null when calculateFee is absent", async () => {
    installFetch({ ethereum: "forbidden", omitCalculateFee: true });
    const limited = await bridgedTokenLookup(loadConfig({}), BRIDGED_WETH_ADDRESS, "1000");
    expect(limited.fees?.homeToForeign.fee).toBe("5");
    expect(limited.fees?.homeToForeign.calculatedFee).toBeNull();
    expect(limited.fees?.foreignToHome.calculatedFee).toBeNull();
  });

  it("reads the in-flight AMB execution context without treating it as history", async () => {
    installFetch({ ethereum: "forbidden", executionContext: true });
    const info = await omnibridgeInfo(loadConfig({}));
    const token = info.mediators.find((row) => row.role === "pulsechain_token");
    expect(token?.amb?.messageSender).toBe(OWNER);
    expect(token?.amb?.messageSourceChainId).toBe("1");
    expect(token?.amb?.note).toMatch(/in-flight/);
    expect(token?.amb?.note).toMatch(/Not a relay/);
    expect(token?.amb?.activeMessageId).toBeNull();
  });

  it("prefers validatorList, caps it at 32, and reads the other public mediator views", async () => {
    installFetch({
      ethereum: "forbidden",
      validatorList: true,
      ambDecimalShift: true,
      managers: true,
    });
    const info = await omnibridgeInfo(loadConfig({}));
    const token = info.mediators.find((row) => row.role === "pulsechain_token");
    expect(token?.amb?.validators?.addresses).toHaveLength(32);
    expect(token?.amb?.validators?.truncated).toBe(true);
    expect(token?.amb?.validators?.addresses[0]).toBe(LONG_VALIDATORS[0]);
    expect(token?.amb?.validators?.addresses).not.toEqual([OWNER, OWNER]);
    expect(token?.amb?.validators?.count).toBe("2");
    expect(token?.amb?.validators?.owner).toBe(OWNER);
    expect(token?.amb?.validators?.interfacesVersion).toBe("1.2.3");
    expect(token?.amb?.bridgeMode).toBe("0xb1516c26");
    expect(token?.amb?.bridgeInterfacesVersion).toBe("3.3.0");
    expect(token?.amb?.decimalShift).toBe("8");
    expect(token?.owner).toBe(OWNER);
    expect(token?.gasLimitManager).toBe(getAddress(GAS_LIMIT_MANAGER));
    expect(token?.gasLimitManagerState?.defaultGasLimit).toBe("200000");
    expect(token?.gasLimitManagerState?.manager).toBe(getAddress(GAS_LIMIT_MANAGER));
    expect(
      token?.gasLimitManagerState?.selectors.every(
        (row) => row.gasLimit === null && row.unset === null,
      ),
    ).toBe(true);
    expect(token?.gasLimitManagerState?.note).toMatch(/unset/);
    expect(token?.forwardingRulesManager).toBe(getAddress(FORWARDING_RULES_MANAGER));
    expect(token?.forwardingRulesManagerOwner).toBe(OWNER);
    expect(token?.gasLimitManagerState?.owner).toBe(OWNER);
    expect(token?.tokenFactory).toBeNull();
    expect(token?.tokenFactoryOwner).toBeNull();
    expect(JSON.stringify(info)).not.toMatch(/apikey|private key/i);
    const looked = await bridgedTokenLookup(loadConfig({}), FORK_WETH_ADDRESS);
    expect(looked.forwarding.pulsechain).toBeNull();
    expect(looked.forwarding.ethereum).toBeNull();
    expect(looked.interest.pulsechain).toBeNull();
    expect(looked.interest.ethereum).toBeNull();
    expect(looked.gasCeilings.ethereum).toBeNull();
    expect(looked.gasCeilings.pulsechain?.defaultGasLimit).toBe("200000");
    expect(
      looked.gasCeilings.pulsechain?.selectors.every(
        (row) => row.gasLimit === null && row.unset === null && row.effective === "200000",
      ),
    ).toBe(true);
    expect(JSON.stringify(looked)).not.toMatch(/invest\(|withdraw\(/);
  });

  it("reads public fee rewards, default limits, wrapped PLS, and bridged-token metadata", async () => {
    const messageId = `0x${"cd".repeat(32)}`;
    installFetch({
      ethereum: "forbidden",
      rewards: true,
      wpls: true,
      factoryImage: true,
      alreadyProcessed: "yes",
      bridgedMeta: true,
      messageViews: true,
    });
    const info = await omnibridgeInfo(loadConfig({}), messageId);
    const token = info.mediators.find((row) => row.role === "pulsechain_token");
    const pls = info.mediators.find((row) => row.role === "pulsechain_pls");
    expect(token?.wplsContract).toBeNull();
    expect(pls?.wplsContract).toBe(getAddress(WPLS_ADDRESS));
    expect(pls?.kindNote).toMatch(/not an e\*/i);
    expect(token?.feeManagerRewards?.count).toBe("33");
    expect(token?.feeManagerRewards?.truncated).toBe(true);
    expect(token?.feeManagerRewards?.addresses).toHaveLength(32);
    expect(token?.feeManagerRewards?.addresses[0]).toBe(REWARD_LIST[0]);
    expect(token?.feeManagerRewards?.mediator).toBe(OMNIBRIDGE_MEDIATORS[1].address);
    expect(token?.feeManagerRewards?.note).toMatch(/does not distribute/i);
    expect(token?.tokenFactory).toBe(getAddress(TOKEN_FACTORY));
    expect(token?.tokenFactoryImage).toBe(getAddress(TOKEN_IMAGE));
    expect(token?.defaultLimits?.dailyLimit).toBe("1000");
    expect(token?.defaultLimits?.note).toMatch(/not inflow/);
    const pulse = info.messages?.filter((row) => row.chain === "pulsechain") ?? [];
    expect(pulse[0]?.alreadyProcessed).toBe(true);
    expect(pulse[0]?.failedMessageGasLimit).toBe("500000");
    expect(pulse[0]?.note).toMatch(/does not relay|not a relay|does not execute/i);
    expect(JSON.stringify(pulse[0])).not.toMatch(/0x[a-fA-F0-9]{130}(?![a-fA-F0-9])/);

    const weth = await bridgedTokenLookup(loadConfig({}), BRIDGED_WETH_ADDRESS);
    expect(weth.pulsechain?.address).toBe(getAddress(BRIDGED_WETH_ADDRESS));
    expect(weth.phexException).toBe(false);
    expect(weth.bridgedContract?.token).toBe(getAddress(BRIDGED_WETH_ADDRESS));
    expect(weth.bridgedContract?.bridgeContract).toBe(OMNIBRIDGE_MEDIATORS[1].address);
    expect(weth.bridgedContract?.agreesWithHomeMediator).toBe(true);
    expect(weth.bridgedContract?.version).toBe("1");
    expect(weth.bridgedContract?.interfacesVersion).toBe("2.5.0");
    expect(weth.bridgedContract?.mintingFinished).toBe(false);
    expect(weth.bridgedContract?.note).toMatch(/does not replace/);
    expect(weth.identity.pulsechainStateFork?.address).not.toBe(weth.bridgedContract?.token);

    const hex = await bridgedTokenLookup(loadConfig({}), EHEX_ADDRESS);
    expect(hex.phexException).toBe(true);
    expect(hex.ethereum?.address).toBe(getAddress(HEX_ADDRESS));
    expect(hex.pulsechain?.address).toBe(getAddress(EHEX_ADDRESS));
    expect(hex.bridgedContract?.token).toBe(getAddress(EHEX_ADDRESS));
    expect(hex.bridgedContract?.token).not.toBe(hex.ethereum?.address);
    expect(hex.identity.pulsechainStateFork?.address).toBe(getAddress(HEX_ADDRESS));
  });

  it("registers both tools as research reads and leaves wallet tools unsigned", () => {
    const schemas = new Map<string, z.ZodObject<z.ZodRawShape>>();
    const server = {
      registerTool: (
        name: string,
        config: { inputSchema?: z.ZodObject<z.ZodRawShape> },
      ) => {
        if (config.inputSchema) schemas.set(name, config.inputSchema);
      },
    };
    resetToolRegistry();
    registerAllTools(server as never, loadConfig({}));
    const meta = getRegisteredTools();
    for (const name of ["omnibridge_info", "bridged_token_lookup"]) {
      const tool = meta.find((row) => row.name === name);
      expect(tool?.category).toBe("chain");
      expect(tool?.write).toBe(false);
      expect(tool?.description).toMatch(/does not relay/i);
      expect(tool?.description).toMatch(/sign/i);
      expect(tool?.description).toMatch(/research only/i);
    }
    const infoTool = meta.find((row) => row.name === "omnibridge_info");
    expect(infoTool?.description).toMatch(/messageHash/);
    expect(infoTool?.description).toMatch(/storedByteLength/);
    expect(infoTool?.description).toMatch(/feeManagerMode/);
    expect(infoTool?.description).toMatch(/owner/);
    expect(infoTool?.description).toMatch(/feeManager\(\)/);
    expect(infoTool?.description).toMatch(/gasLimitManager/);
    expect(infoTool?.description).toMatch(/tokenFactory/);
    expect(infoTool?.description).toMatch(/bridgeMode/);
    expect(infoTool?.description).toMatch(/numAffirmationsSigned/);
    expect(infoTool?.description).toMatch(/messageFixed/);
    expect(infoTool?.description).toMatch(/transactionHash/);
    expect(infoTool?.description).toMatch(/messageSender/);
    expect(infoTool?.description).toMatch(/outcome/);
    expect(infoTool?.description).toMatch(/alreadyProcessed/);
    expect(infoTool?.description).toMatch(/defaultLimits/);
    expect(infoTool?.description).toMatch(/wplsContract/);
    const lookupTool = meta.find((row) => row.name === "bridged_token_lookup");
    expect(lookupTool?.description).toMatch(/forwarding/);
    expect(lookupTool?.description).toMatch(/interest/);
    expect(lookupTool?.description).toMatch(/maxAvailablePerTx/);
    expect(lookupTool?.description).toMatch(/getFee/);
    expect(lookupTool?.description).toMatch(/registration/);
    expect(lookupTool?.description).toMatch(/nativeTokenAddress/);
    expect(lookupTool?.description).toMatch(/tokenRequestGasLimit/);
    expect(lookupTool?.description).toMatch(/not the PulseChain e\*/);
    expect(lookupTool?.description).toMatch(/bridgedContract/);
    expect(Object.keys(schemas.get("omnibridge_info")?.shape ?? {})).toEqual([
      "messageId",
    ]);
    expect(Object.keys(schemas.get("bridged_token_lookup")?.shape ?? {})).toEqual([
      "address",
      "amount",
    ]);
    expect(Object.keys(schemas.get("prepare_transaction")?.shape ?? {})).not.toContain(
      "chain",
    );
    expect(Object.keys(schemas.get("prepare_swap")?.shape ?? {})).not.toContain("chain");
    expect(meta.filter((row) => row.write)).toEqual([]);

    resetToolRegistry();
    registerAllTools(
      server as never,
      testAppConfig({ agentWalletEnabled: true }),
    );
    expect(getRegisteredTools().filter((row) => row.write).map((row) => row.name)).toEqual(
      [...WALLET_WRITE_TOOL_NAMES],
    );
  });
});
