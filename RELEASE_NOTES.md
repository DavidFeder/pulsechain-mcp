# Unreleased

Install from GitHub. Clone the repository, run `npm install` and `npm run build`, then point the MCP host at `node` and the absolute path to `dist/index.js`. A published npm package is not the install path. Research-only default and wallet behavior are unchanged.

# Release notes — pulsechain-mcp 1.2.16

## What shipped (1.2.16)

- `get_recent_swaps` with `chain=ethereum` still returns DexScreener pair activity. `swaps` is a short public window of v2 and v3 Swap logs (at most 20 blocks, 4 pairs, and 25 rows) with pair, token0, token1, and raw amounts. An empty window stays empty. A missing token read leaves tokens null. This is not USD and not `getReserves`.
- `get_wallet_swaps` with `chain=ethereum` still keeps known Uniswap, SushiSwap, 1inch, 0x, and Paraswap router transactions, including failed ones. One receipt Swap log fills pair, tokens, and amounts. Several logs are returned as `hops`. Failed or undecoded rows leave those fields null.
- Omit `chain` and the PulseX paths are unchanged. `get_smart_money_feed` still does not invent swaps. No new tool names. No signing, quotes, or transaction construction.

# Release notes — pulsechain-mcp 1.2.15

## What shipped (1.2.15)

- `get_market_overview` with `chain=ethereum` adds `defillama_derivatives`: at most eight protocol rows with a finite 24h figure. A failed read stays null and does not clear TVL. Overview chart breakdowns are not copied.
- The Ethereum stablecoin section adds `daily`: at most the last 8 chain-total USD points. A missing point is omitted. A failed chart read leaves `daily` empty and keeps the snapshot. Per-asset chart series are not copied.
- Ranked Ethereum pairs, recent activity, `get_token_price`, and `get_token_liquidity` include `boosts_active` when DexScreener publishes it on the pair. That count is not a lookup of the latest boosts page. A missing count is omitted on rankings and stays null on activity, price, and liquidity. Omit `chain` and PulseChain pair payloads do not add that field.
- `omnibridge_info` adds `failedMessageGasLimit` on an optional `messageId`. It is a public AMB view. Calldata and signature bytes are not returned. This is not a relay.
- `get_block` fails closed when an RPC block header omits `transactions` or returns a non-array, instead of reporting 0. An empty array still returns 0.
- `kill_switch` and `revoke` are a sticky emergency stop. The agent cannot clear a kill. No spend caps or allowlists were added.
- No new tool names. No signing, relay, or transaction construction. Health and the tool list stay PulseChain-only when no `ETHEREUM_*` variable is set.

# Release notes — pulsechain-mcp 1.2.14

## What shipped (1.2.14)

- Ethereum `get_top_pairs`, `get_smart_money_feed`, `get_recent_swaps`, `get_token_price`, and `get_token_liquidity` include published DexScreener m5 volume and transaction windows, shorter price changes, pair labels, and base and quote liquidity. A missing figure is omitted on rankings and stays null on activity, price, and liquidity. This is not a new DEX client and not PulseX.
- `get_market_overview` with `chain=ethereum` adds `revenue_24h` on the fees section and on a protocol row only when DefiLlama publishes a finite figure. It is not summed from protocol rows. Chart series are not copied. A missing figure is omitted. PulseX volume stays empty.
- `blockscout_token_overview` with `chain=ethereum` adds holder `name`, `is_contract`, and `is_verified`, plus `transfers_count`, when the public explorer reports them. A missing label or counter stays null. Omit `chain` and the PulseChain holder rows stay address and value only.
- `get_holder_leagues` with `chain=ethereum` includes a public holder name and verification flag when the explorer reports them.
- `get_token_info` with `chain=ethereum` adds `contract_creator` and `creation_tx_hash` from the public creation record. A missing record stays null and does not clear name, symbol, or supply.
- `omnibridge_info` adds `defaultLimits` (public address(0) limit slots, not a token's limits and not inflow), `wplsContract` on a PLS mediator (wrapped PLS, not an e* token), `feeManagerRewards` from `rewardAddressList`, and `tokenFactoryImage` from `tokenImage()` (the factory template, not a bridged token). An optional `messageId` adds `alreadyProcessed` from `isAlreadyProcessed` on the collected signature count. Calldata and signature bytes are not returned.
- `bridged_token_lookup` adds `bridgedContract` (`bridgeContract`, version, interface version, and `mintingFinished`) on the bridged token. `bridgeContract` does not replace the resolved address. pHEX remains the preferred HEX exception. The same-address state-fork copy stays distinct from the bridged e* token.
- No new tool names. No signing, relay, or transaction construction. Health and the tool list stay PulseChain-only when no `ETHEREUM_*` variable is set.

# Release notes — pulsechain-mcp 1.2.13

## What shipped (1.2.13)

- `get_wallet_swaps` with `chain=ethereum` classifies public explorer transactions to known Uniswap, SushiSwap, 1inch, 0x, and Paraswap routers. Failed router calls stay in the list. Other venues are omitted and are not treated as zero activity.
- `quotes=extended` on the Ethereum DexScreener rankings and activity tools also includes stETH. Omit `quotes` and the WETH-only list is unchanged. On PulseChain those addresses are state-fork copies, not bridged e* tokens.
- Ranked Ethereum pairs include published `market_cap` and `fdv` when DexScreener publishes them. A missing figure is omitted.
- `get_token_price` with `chain=ethereum` adds `price_change_m5` when the public pair publishes a finite change. A missing window stays null.
- Ethereum holder leagues, holder rank, and `blockscout_token_overview` add `top1_share` and `top10_share` from the public holder sample. The sample is not the full holder set. A missing supply leaves those shares null.
- `get_token_info` with `chain=ethereum` adds a soft explorer verification hint (`verified`, `contract_name`, `compiler_version`, `proxy`, `implementation`). SourceCode and ABI bodies are not returned. A failed source read leaves those fields null or `verified` false and does not clear name, symbol, or supply.
- `omnibridge_info` names a known AMB `dataSelectorName`, dedupes optional `messageId` rows by AMB bridge address with `sharedAmbWith`, and reports `maxGasPerTx` plus `gasLimitWithinMax` as a pure comparison. Calldata and signature bytes are not returned.
- `bridged_token_lookup` adds `recentDays` (at most eight mediator-day spent and executed counters on the PulseChain and, when configured, Ethereum mediators). Those counters are not USD inflow or outflow. When `amount` is supplied, `calculatedFee` is the public `calculateFee` view for that amount. It is not collected and is not a relay. pHEX remains the preferred HEX exception.
- No new tool names. No signing, relay, or transaction construction. Health and the tool list stay PulseChain-only when no `ETHEREUM_*` variable is set.

# Release notes — pulsechain-mcp 1.2.12

## What shipped (1.2.12)

- Ethereum `get_top_pairs`, `get_top_tokens`, `get_smart_money_feed`, and `get_recent_swaps` include published DexScreener h1 and h6 volume, the h24 price change, and pair age. A missing figure is omitted on rankings and stays null on activity. `best_pair_price_change_h24` is the change on the pair with the largest selected metric, not a weighted average. `quotes=major` and the WETH-only default are unchanged. `quotes` is still rejected on PulseChain.
- `get_token_price` with `chain=ethereum` adds `fdv`, `price_native`, and the quote token of the deepest pair when DexScreener publishes them. A missing figure stays null.
- `get_token_liquidity` with `chain=ethereum` orders pools by published USD liquidity. `price_usd` is set only when this token is the base token.
- `get_token_info` with `chain=ethereum` adds `total_supply_raw` from `totalSupply()`, or from the explorer when the RPC read does not answer. A missing supply stays null and is not reported as zero.
- `get_market_overview` with `chain=ethereum` adds `defillama_bridges`. The protocol list is at most eight rows with a finite 24h figure. Chart series are not copied. A failed read stays null and does not clear TVL. PulseX volume stays empty.
- `omnibridge_info` adds `allowReentrantRequests` and `owner()` on the token factory, gas-limit manager, and forwarding-rules manager when those contracts are set. A missing view stays null.
- `bridged_token_lookup` adds the no-arg mediator `requestGasLimit`, `mappingProbe` (raw home and foreign views; both set does not choose a counterpart), interest `implementationOwner`, and `forkLockedBalance` (ERC-20 `balanceOf` the home mediator on the same-address state-fork token). That balance is not the bridged e* token, not total supply, and not inflow. pHEX remains the preferred HEX exception.
- No new tool names. No signing, relay, or transaction construction. Health and the tool list stay PulseChain-only when no `ETHEREUM_*` variable is set.

# Release notes — pulsechain-mcp 1.2.11

## What shipped (1.2.11)

- `quotes=extended` on `get_top_tokens`, `get_top_pairs`, `get_honeypots`, `get_scam_alerts`, `get_smart_money_feed`, and `get_recent_swaps` when `chain=ethereum`. The set is the 1.2.10 major quotes (WETH, USDC, USDT, DAI) plus Ethereum WBTC. Pair addresses are deduped. Omit `quotes` and the WETH-only read is unchanged. `quotes=major` stays the previous set. `quotes` is rejected on PulseChain. It is not a swap quote. On PulseChain those addresses are state-fork copies, not bridged e* tokens. WBTC here is not eWBTC.
- `get_token_price` with `chain=ethereum` adds `price_change_h1` and `price_change_h6` when the public pair publishes a finite change. A missing window stays null.
- `get_token_safety` with `chain=ethereum` uses public DexScreener USD liquidity and the oldest pair creation time when they are published. A missing figure is omitted rather than scored as zero. PulseX reserves are not read. Omit `chain` and the PulseChain score is unchanged.
- `get_market_overview` with `chain=ethereum` adds `defillama_yields`. The list is at most eight Ethereum pools with a finite TVL and APY. A missing figure is omitted. The full yields list is not copied. A failed read stays null and does not clear TVL. PulseX volume, pair counts, PLS price, and gainers stay empty.
- `defillama_pulsechain_tvl` with `chain=ethereum` adds `daily`, at most the last eight historical points. A failed history read leaves `daily` empty and keeps the snapshot. Omit `chain` and the PulseChain snapshot is unchanged.
- `omnibridge_info` adds `requiredSignatures` and whether the collected message count or affirmation count meets it. A missing count stays null and is not treated as zero. Signature bytes are not returned.
- `bridged_token_lookup` adds `bridgedLockedBalance` (ERC-20 `balanceOf` the home mediator on the bridged token) and, when Ethereum RPC is configured, `ethereumMediatorAccounted` (`mediatorBalance` on the Ethereum mediator). `ethereumMediatorLimits` also reports decimal shift, registration flags, and day totals, using the 2-arg day view when the 1-arg view is absent. These reads do not invest, withdraw, relay, or sign. pHEX remains the preferred HEX exception. The same-address state-fork copy stays distinct from the bridged e* token.
- No new tool names. No signing, relay, or transaction construction. Health and the tool list stay PulseChain-only when no `ETHEREUM_*` variable is set.

# Release notes — pulsechain-mcp 1.2.10

## What shipped (1.2.10)

- `quotes=major` on `get_top_tokens`, `get_top_pairs`, `get_honeypots`, `get_scam_alerts`, `get_smart_money_feed`, and `get_recent_swaps` when `chain=ethereum`. The quote set is Ethereum WETH, USDC, USDT, and DAI. Pair addresses are deduped. Omit `quotes` and the WETH-only DexScreener read is the same as 1.2.9. `quotes` is rejected when `chain` is omitted or `pulsechain`. On `get_recent_swaps` it cannot be combined with `pair` or `token`. It is not a swap quote and it does not build a transaction. A missing figure is still omitted. If one anchor fails and another succeeds, the list is kept and marked partial.
- `get_market_overview` with `chain=ethereum` keeps the PulseX volume, pair-count, PLS price, and gainer fields empty. Each DefiLlama overview section now includes at most eight protocol rows that have a finite `total24h`. The stablecoin section lists USD-pegged assets with a finite Ethereum circulating figure. A missing figure is omitted. Chart breakdowns are not copied. A failed asset list leaves `leaders` null and does not clear `circulating_usd`.
- Ethereum `get_holder_leagues`, `get_holder_rank`, and `blockscout_token_overview` add `supply_distribution` for the public holder sample. Shares are raw balances divided by the reported total supply. The sample is not the full holder set. A missing supply or an unparsable balance leaves `share` null. Omit `chain` and the PulseChain holder payloads are unchanged.
- `blockscout_contract_abi` with `chain=ethereum` adds `evmVersion`, `optimizerRuns`, and `licenseType` when the explorer reports them. An empty string stays null. Optimizer runs of `0` stays `0`. Omit `chain` and those keys are absent.
- `omnibridge_info` adds `outcome` on an optional `messageId`. A stored payload with the public AMB header also returns `request` (sender, executor, gas, chain ids, data selector, and data length). The calldata is not returned. A short payload stays unrecognized and keeps `storedByteLength`. `gasLimitManagerState` reports the manager default and the public execution selectors. A zero mapping means unset, not a zero-gas transaction.
- `bridged_token_lookup` adds `forwarding`, `interest`, and `gasCeilings` for the PulseChain home mediator and, when Ethereum RPC is configured, the Ethereum mediator. A missing view stays null. These reads do not invest, withdraw, relay, or sign. pHEX remains the preferred HEX exception. The same-address state-fork copy stays distinct from the bridged e* token.
- No new tool names. No signing, relay, or transaction construction. Health and the tool list stay PulseChain-only when no `ETHEREUM_*` variable is set.

# Release notes — pulsechain-mcp 1.2.9

## What shipped (1.2.9)

- `chain=ethereum` on `get_smart_money_feed`, `get_recent_swaps`, and `get_wallet_swaps`. The feed is public DexScreener Ethereum WETH pools whose 24h volume is above `minUsd`. It does not list individual swaps and it is not a whale database. Recent activity is pair-level volume and transaction counts, and `swaps` stays empty. Wallet history is the public Ethereum explorer `txlist` limited to known Uniswap routers. Failed router calls stay in the list. Other venues are omitted and are not treated as zero activity. A missing DexScreener figure stays null. Omit `chain` and the PulseX subgraph calls are the same as 1.2.8.
- `get_market_overview` with `chain=ethereum` adds `defillama_options` and `defillama_aggregators`. Protocol rows are not copied. PulseX `volume_24h`, pair counts, PLS price, and gainers stay empty. A failed section stays null and does not clear TVL. Omit `chain` and the PulseX overview is unchanged.
- `get_token_price` and `get_token_liquidity` with `chain=ethereum` include `txns_h24` from the same public DexScreener pair. A missing buy or sell count stays null.
- `omnibridge_info` adds AMB `messageSender` and `messageSourceChainId`. Those are the in-flight execution context, not a historical sender. An optional `messageId` also reports `transactionHash`. No signature bytes are returned.
- `bridged_token_lookup` adds `nativeTokenAddress` on the home mediator. It does not replace the resolved Ethereum or PulseChain address. `tokenRequestGasLimit` is `requestGasLimit(token)` on the PulseChain mediator and, when Ethereum RPC is configured, on the Ethereum mediator. It is not a transaction. pHEX remains the preferred HEX exception. The same-address state-fork copy stays distinct from the bridged e* token.
- No new tool names. No signing, relay, or transaction construction. Health and the tool list stay PulseChain-only when no `ETHEREUM_*` variable is set.

# Release notes — pulsechain-mcp 1.2.8

## What shipped (1.2.8)

- `get_market_overview` with `chain=ethereum` still leaves PulseX `volume_24h`, pair counts, PLS price, and gainers empty. It adds separate DefiLlama sections: Ethereum DEX volume, Ethereum fees, and USD-pegged stablecoin circulation. A missing figure stays null. A failed section does not clear TVL. Omit `chain` and the PulseX overview is the same as 1.2.7.
- `get_scam_alerts` with `chain=ethereum` screens public DexScreener pools that include Ethereum WETH. It is a heuristic. It does not scan ABIs, it is not PulseX, and it does not confirm a scam. A missing volume, liquidity, age, or trade count is skipped rather than scored as zero. LP-burn alerts are omitted and are not treated as clean. Omit `chain` and the PulseX subgraph path is unchanged.
- DexScreener tools still default to PulseChain. `dexscreener_boosts_latest` `ranking=top` reads the top boosts feed. Omit `ranking` and the latest feed is unchanged. `dexscreener_profiles_latest` accepts `feed=community_takeovers` or `feed=ads`. Omit `feed` and the profiles payload is unchanged. `dexscreener_tokens` `includeOrders=true` reads public orders for at most five token addresses. Omit it and orders are not requested.
- `omnibridge_info` adds the mediator `owner()` (separate from the upgradeability owner), a `feeManager()` fallback when `feeManagerContract()` is absent, `gasLimitManager`, `forwardingRulesManager`, `tokenFactory`, the AMB `bridgeMode`, the AMB interface version, and the AMB global decimal shift. That shift is not the per-token mediator shift. An optional `messageId` also reports `numAffirmationsSigned`, `affirmationsSigned`, `messagesSigned`, and `messageFixed`. No signature bytes are returned.
- `bridged_token_lookup` keeps the resolved PulseChain address. Day totals use the 1-arg view, or the 2-arg view with the mediator day when the 1-arg view is absent. A missing total stays null. `registration` reports the home mediator's bridged-token view and does not replace the resolved address. When Ethereum RPC is configured, `ethereumMediatorLimits` is a separate Ethereum mediator view. Its `bridgedTokenAddress` is not the PulseChain e* token. pHEX remains the preferred HEX exception. The same-address state-fork copy stays distinct from the bridged e* token.
- No new tool names. No signing, relay, or transaction construction. Health and the tool list stay PulseChain-only when no `ETHEREUM_*` variable is set.

# Release notes — pulsechain-mcp 1.2.7

## What shipped (1.2.7)

- `chain=ethereum` on `get_top_tokens`, `get_top_pairs`, and `get_honeypots`. Those reads use public DexScreener pools that include Ethereum WETH (`0xC02a…`). On PulseChain that same address is the state-fork copy, not bridged WETH. The list is not every Ethereum pair and not PulseX. A missing volume, liquidity, or transaction count is left out rather than scored as zero. The honeypot screen is a heuristic only. It does not scan ABIs and it does not confirm a honeypot. Omit `chain` and the PulseX subgraph calls are the same as 1.2.6.
- `chain=ethereum` on `defillama_pulsechain_tvl` and `defillama_pulsechain_protocols`. Both use the exact DefiLlama chain name Ethereum. Protocols without a finite Ethereum TVL are omitted. The tool names stay. Omit `chain` and the PulseChain payloads are unchanged.
- DexScreener tools accept `chain=ethereum`. Omit `chain` and they stay on PulseChain, including an explicit `chainId`. A `chain` value that disagrees with `chainId` is rejected.
- `omnibridge_info` adds `feeManagerMode` from the public fee-manager view. An optional `messageId` also reports `messageHash` and `storedByteLength`. `bridged_token_lookup` adds `maxAvailablePerTx` and a public `getFee` view for the Ethereum original (`homeToForeign` and `foreignToHome`). Those figures are not a fee that was collected, and they are not a relay. pHEX and the bridged e* versus same-address state-fork distinction are unchanged.
- No new tool names. No signing, relay, or transaction construction. Health and the tool list stay PulseChain-only when no `ETHEREUM_*` variable is set.

# Release notes — pulsechain-mcp 1.2.6

## What shipped (1.2.6)

- `chain=ethereum` on `get_token_history` and `get_market_overview`. History reads public DefiLlama daily price points for the Ethereum contract. A missing series stays empty. Open, high, low, and volume are not invented. Market overview reads DefiLlama Ethereum TVL and the last eight historical TVL points. PulseX volume, pair counts, and gainers stay empty. Omit `chain` and both calls are the same as 1.2.5.
- `omnibridge_info` adds the bridge interface version and the AMB source and destination chain ids. `bridged_token_lookup` adds `mediatorBalance` of the Ethereum original on the PulseChain token mediator. `get_bridge_stats` with `chain=ethereum` also reads `mediatorBalance` on both token mediators. Those figures are not inflow or outflow. No relay, signing, or transaction construction. pHEX and the bridged e* versus same-address state-fork distinction are unchanged.
- No new tool names. Health and the tool list stay PulseChain-only when no `ETHEREUM_*` variable is set.

# Release notes — pulsechain-mcp 1.2.5

## What shipped (1.2.5)

- `chain=ethereum` on `hex_stake_summary` and `get_bridge_stats`. The stake summary reads original HEX at the same address as pHEX. It does not list bridged eHEX. USD context comes from a public DexScreener pair and is omitted when that pair is missing. Omit `chain` and the PulseChain pHEX summary is the same as 1.2.4.
- `get_bridge_stats` with `chain=ethereum` reads `balanceOf` the Ethereum token mediator and `totalSupply` of each curated bridged token. Inflow and outflow stay null. Omit `chain` and the PulseX liquidity proxy is unchanged.
- `omnibridge_info` adds the AMB owner, the active message id, the validator set, and the fee-manager reward address. An optional `messageId` also reports `messageCallStatus`. `bridged_token_lookup` adds bridged `totalSupply`. The Ethereum mediator balance is included only when `ETHEREUM_RPC_URLS` or `ETHEREUM_RPC_URL` is set. No relay, signing, or transaction construction. pHEX and the bridged e* versus same-address state-fork distinction are unchanged.
- No new tool names. Health and the tool list stay PulseChain-only when no `ETHEREUM_*` variable is set.

# Release notes — pulsechain-mcp 1.2.4

## What shipped (1.2.4)

- `chain=ethereum` on `get_token_price` and `get_token_liquidity`. Both use public DexScreener Ethereum pairs. Price is taken only when this address is the base token. A missing pair does not invent a USD price or a zero-liquidity score. Omit `chain` and the PulseChain call is the same as 1.2.3.
- `omnibridge_info` adds the AMB validator contract and deployed block. An optional `messageId` also reports collected signatures, the failed receiver, and the failed data hash. `bridged_token_lookup` adds `executionMaxPerTx`. No relay, signing, or transaction construction. pHEX and the bridged e* versus same-address state-fork distinction are unchanged.
- No new tool names. Health and the tool list stay PulseChain-only when no `ETHEREUM_*` variable is set.

# Release notes — pulsechain-mcp 1.2.3

## What shipped (1.2.3)

- `chain=ethereum` on `get_token_safety` and `get_holder_leagues`. Safety omits PulseX liquidity and token age instead of scoring them as zero. Holder leagues use the public Ethereum explorer and a public DexScreener price, and omit USD tiers when that price is missing. PLS, WPLS, PLSX, and INC stay PulseChain-only. Omit `chain` and the PulseChain call is the same as 1.2.2.
- `omnibridge_info` adds the mediator request gas limit, the fee-manager address, AMB gas price, and an optional `messageId` view (stored, failed, or not stored). `bridged_token_lookup` adds remaining daily and execution headroom. No relay, signing, or transaction construction. pHEX and the bridged e* versus same-address state-fork distinction are unchanged.
- No new tool names. Health and the tool list stay PulseChain-only when no `ETHEREUM_*` variable is set.

# Release notes — pulsechain-mcp 1.2.2

## What shipped (1.2.2)

- `chain=ethereum` on `get_wallet_balances`, `check_address_risk`, `get_deployer_reputation`, `get_funding_tree`, and `get_holder_rank`. Wallet discovery defaults to the Ethereum originals. Risk, deployer, and funding reads do not apply PulseChain known-contract labels. Omit `chain` and the PulseChain call is the same as 1.2.1.
- `omnibridge_info` includes public AMB views (required confirmations, max gas per transaction, required signatures) on each mediator's bridge contract. `bridged_token_lookup` adds decimal shift, daily spent and executed totals, and an optional `amount` that views `withinLimit` and `withinExecutionLimit`. No relay, signing, or transaction construction.
- No new tool names. Health and the tool list stay PulseChain-only when no `ETHEREUM_*` variable is set.

# Release notes — pulsechain-mcp 1.2.1

## What shipped (1.2.1)

- `chain=ethereum` on `get_portfolio`, `get_token_allowance`, `blockscout_token_overview`, `blockscout_contract_abi`, `blockscout_address_activity`, `hex_global_state`, and `hex_stakes_for_address`. Public Ethereum RPC and explorer defaults are unchanged. Omit `chain` and the PulseChain call is the same as 1.2.0.
- `get_portfolio` on Ethereum defaults to native ETH plus DAI, HEX, USDC, USDT, WETH, and WBTC (the Ethereum originals). `hex_stake_summary` stays PulseChain pHEX only.
- `omnibridge_info` includes the curated bridged-versus-state-fork pairs. `bridged_token_lookup` and `get_token_info` `crossChain=true` state which address is the Ethereum original, which is the same-address state-fork copy, and which is the bridged e* asset. pHEX remains the preferred HEX exception. e* stays bridged. p* stays the state-fork copy.
- No Ethereum signing, bridge relay, or transaction construction. Health and the tool list stay PulseChain-only when no `ETHEREUM_*` variable is set.

## About

Repository topics: pulsechain, mcp, web3, defi, hex, and pulsex.

# Release notes — pulsechain-mcp 1.2.0

## What shipped (1.2.0)

- Optional Ethereum mainnet research reads on existing tools (`chain=ethereum`): native balance, ERC-20 balance and metadata, `eth_call`, blocks, explorer history, transactions, gas and fee history, `eth_estimateGas`, and `eth_getLogs` (`blockscout_event_logs`). `read_contract` can batch up to 20 Ethereum calls through Multicall3. `get_token_info` `crossChain=true` is the no-RPC same-address comparison (state-fork, bridged e*, pHEX exception). No Ethereum signing.
- Public defaults when those env vars are unset: `https://ethereum-rpc.publicnode.com` (fallback `https://ethereum.publicnode.com`) and `https://eth.blockscout.com/api` (no key).
- PulseChain defaults and the wallet are unchanged. Existing tool names stay. Research-only `omnibridge_info` and `bridged_token_lookup` read the official bridge.pulsechain.com mediators (no relay or signing) with PulseChain RPC alone.
- Agent guidance and the example configs include copy-paste prompts. `ETHEREUM_*` stays optional and is not required for normal PulseChain use.

# Release notes — pulsechain-mcp 1.0.15

## What shipped (1.0.15)

- Offline g4mm4 execution and beacon endpoints are removed (`rpc-pulsechain.g4mm4.io`, `rpc-testnet-pulsechain.g4mm4.io`). Those hosts no longer resolve.
- Default mainnet failover starts with official `https://rpc.pulsechain.com`, then canonical PublicNode (`https://pulsechain-rpc.publicnode.com`), the legacy PublicNode host, and PulseChainStats.
- Testnet defaults to `https://rpc.v4.testnet.pulsechain.com`.
- A configured `PULSECHAIN_RPC_URLS` value is still used as written. Delete any copied offline hosts, then restart the MCP host so `pulsechain_health.version` is **1.0.15**.

Version surfaces: package, `SERVER_VERSION`, health, and Docker tag **1.0.15**.

# Release notes — pulsechain-mcp 1.0.14

## What shipped (1.0.14)

- MCP TypeScript SDK pins move together off **2.0.0**: `@modelcontextprotocol/server` and `@modelcontextprotocol/codemod` **2.4.0**, `@modelcontextprotocol/node` **2.1.2**. Protocol mode stays `dual:2026-07-28+2025-11-25`.
- Each `McpServer` sets `maxToolInputElements` to 10,000 so one tool call cannot carry an unbounded array or object into schema validation. Ordinary tool arguments, including a single contract ABI on `read_contract`, stay under that cap.
- Streamable HTTP keeps the SDK’s default 4 MiB body limit. `zod` is at least **4.6.6**, and the HTTP adapter uses `hono@4.13.23` with `@hono/node-server@2.1.11`. Restart the MCP host so `pulsechain_health.version` is **1.0.14**.

Version surfaces: package, `SERVER_VERSION`, health, and Docker tag **1.0.14**.

# Release notes — pulsechain-mcp 1.0.13

## What shipped (1.0.13)

- Run Node.js **24.22.1** (Active LTS). **22.23.4** and **26.12.1** are the other 21 October 2026 security releases. Node.js 20 is end of life and is not an accepted engine.
- Docker base image is `node:24.22.1-alpine`. CI tests 22.23.4, 24.22.1, and 26.12.1.
- No tool or wallet behavior change. After upgrading Node, restart the MCP host so `pulsechain_health.version` is **1.0.13**.

Version surfaces: package, `SERVER_VERSION`, health, and Docker tag **1.0.13**.

# Release notes — pulsechain-mcp 1.0.12

## What shipped (1.0.12)

- `pump_tires_coin` is a read-only chain 369 status check. It says whether a coin is still on the Pump.tires curve or has graduated.
- The platform PUMP token is labeled as the platform token, not a launched coin. An address the factory does not list is not marked graduated.
- Progress uses the documented 200,000,000 PLS bid only when the factory exposes it. The tool does not create, buy, or burn a coin.
- Tool counts **90** / **80** slim. Full profile **105** / **95**.

Version surfaces: package, `SERVER_VERSION`, health, and Docker tag **1.0.12**.

# Release notes — pulsechain-mcp 1.0.11

## What shipped (1.0.11)

- `pulsex_buy_and_burn` is a read-only chain 369 status check for the PulseX buyback proxy. It reports whether `paused()` or `enabled()` says the contract is running, and how much PLSX sits at the dead address versus inside the buyback.
- If those views are missing, `running` is unknown. The tool does not guess from admin gates, and it does not call `buyAndBurn` or `convertLps`.
- Tool counts **89** / **79** slim. Full profile **104** / **94**.

Version surfaces: package, `SERVER_VERSION`, health, and Docker tag **1.0.11**.

# Release notes — pulsechain-mcp 1.0.10

## What shipped (1.0.10)

- `hex_stake_summary` is a read-only PulseChain pHEX stake summary: days left, ending-soon, approximate T-shares, principal, and a share-rate yield estimate.
- Yield is omitted when current day or share rate is missing. It is not an endStake payout, an audit, or financial advice.
- pHEX and eHEX USD context comes from existing PulseX or DexScreener reads. No Ethereum RPC.
- Tool counts **88** / **78** slim. Full profile **103** / **93**.

Version surfaces: package, `SERVER_VERSION`, health, and Docker tag **1.0.10**.

# Release notes — pulsechain-mcp 1.0.9

## What shipped (1.0.9)

- Liquid Loans nominal ICR is PLS per USDL, not a percent. Vault debt and collateral are the entire amounts used for ICR, and `netDebtUsdl` subtracts the gas reserve.
- Price reads simulate `fetchPrice` and report oracle status. `lastGoodPrice` is the fallback.
- `liquid_loans_position` reads a compounded stability-pool deposit, LOAN stake, and collateral surplus. The system snapshot adds pool debt share and the lowest-ICR vault.
- Tool counts **87** / **77** slim. Full profile **102** / **92**.

Version surfaces: package, `SERVER_VERSION`, health, and Docker tag **1.0.9**.

# Release notes — pulsechain-mcp 1.0.8

## What shipped (1.0.8)

- Default RPC list leads with canonical PublicNode (`https://pulsechain-rpc.publicnode.com`). Legacy `pulsechain.publicnode.com` still answers chain id 369 and stays in the fallback list. RPC posts send `User-Agent: pulsechain-mcp`.
- `piteas_prepare_swap` reads ERC-20 allowance when `owner` is set and returns unsigned approve calldata when it is short. Pass `proposalQuoteReview` into `propose_agent_tx` so review shows the quote even when the router selector is unknown. Stale quotes are labeled and do not block the send.
- `transfer_token` proposes an ERC-20 transfer (no broadcast). `USDL` and `LOAN` are explicit catalog symbols, not aliases of DAI or USD.
- `liquid_loans_system` and `liquid_loans_vault` are read-only.
- Tool profile defaults to **slim** (86 wallets-on / 76 research-only). `PULSECHAIN_TOOL_PROFILE=full` restores 15 legacy `pulsechain_*` aliases.

Version surfaces: package, `SERVER_VERSION`, health, and Docker tag **1.0.8**.

# Release notes — pulsechain-mcp 1.0.7

Public package: **[pulsechain-mcp](https://github.com/DavidFeder/pulsechain-mcp)**.

## What shipped (1.0.7)

Operator-trust cleanup and remaining review items from PRs #18–#19. If you fund an agent wallet, the agent can spend it.

- **Wallet:** removed fake spend caps, allowlists, confirm/MRTR write gates, and leftover “display-only limit” fields. Send-time blocks: kill switch, `enabled=false`, invalid address/value.
- **Default:** `AGENT_WALLET_ENABLED` unset/empty → false. Signing is opt-in (`true` + 64-hex master key).
- **Testnet / tools:** official v4 explorer + PulseX subgraphs; canonical `get_token_transfers`; live `eth_chainId` before sign; heuristic scores labeled not settlement-grade.
- **Packaging:** npm pack includes `scripts/` (`generate-wallet-env`, write-only `.env.wallet`, `install-for-host`).
- **Version surfaces:** package, `SERVER_VERSION`, health, docs, Docker/compose report **1.0.7**. Tool counts **97** / **88**.

Dual-era MCP (`2026-07-28` + `2025-11-25`), AES-256-GCM keys, unique `AGENT_WALLET_DIR`, and research-first agent install remain.

## Upgrade

```bash
git pull
npm install
npm run build
# Prefer: node scripts/install-for-host.mjs --host <host> --mode research
# reload the MCP host so pulsechain_health.version shows 1.0.9
```

Optional smoke after reload:

1. `pulsechain_health` → version `1.0.9`, `toolProfile` `slim`
2. Research-only: write tools are absent from `tools/list` while `AGENT_WALLET_ENABLED` is unset or `false`
3. Wallets-on: `agent_wallet_status` shows `fundingAuthorizesSpend: true`; no spend-cap / confirm write gates
4. Legacy `pulsechain_*` aliases stay off unless `PULSECHAIN_TOOL_PROFILE=full`

Tags **v1.0.0**–**v1.0.8** remain historical; **v1.0.9** is this release.

## What shipped earlier

- **1.0.6:** agent-surface, chain/policy correctness, reliability, and packaging (PRs #3–#16).
- **1.0.5:** review-hardening (configured-chain signing, confirm binds proposal contents, analytics skip/path/TVL/volume-window fixes).
- **1.0.4:** `phiat_dashboard` + `piteas_accumulation_plan` (research-only quote analytics).
- **1.0.3:** key-install hygiene (write-only recovery text; no console.log key recipe).
- **1.0.2:** agent-safe install path (research-first, write-only keys, install-for-host).
- **1.0.1:** pair ranking trust polish, legacy caps display-only markers, PulseSwap readiness flags.
- **1.0.0:** public stable major; MCP SDK **2.0.0**; dual-era protocol; OT wallets.

## Residual honesty (unchanged product limits)

| Residual | Meaning |
|----------|---------|
| Multiproc | Process-local barrier; not multi-writer-safe across hosts sharing a dir |
| Confirm / MRTR | Unused for wallet writes; host UX only if present — not a cryptographic security product |
| Legacy `MAX_PLS_*` | Removed as product spend-caps; operator-trust is funding + kill_switch + `enabled=false` (not hard spend gates) |
| Windows file modes | chmod 600/700 is best-effort; use NTFS ACLs for real restriction |
| Host reload | Install session doctor ≠ tools injected into the same chat |
| Analytics quotes | Piteas/BlockScout/DexScreener data is advisory research — heuristic_directional, not settlement-grade |

## Operator-trust reminder

Funding the agent is authorization. Fund only what you accept the agent may spend. Prefer small balances + kill_switch.
