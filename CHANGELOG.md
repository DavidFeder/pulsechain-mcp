# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

Install from GitHub. Clone the repository, run `npm install` and `npm run build`, then point the MCP host at `node` and the absolute path to `dist/index.js`. A published npm package is not the install path. Research-only default and wallet behavior are unchanged.

## [1.2.16] - 2026-12-14

`get_recent_swaps` with `chain=ethereum` still returns DexScreener pair activity. `swaps` is a short public window of v2 and v3 Swap logs: at most 20 blocks, at most 4 pairs, and at most 25 rows. Each row has the pair (the log address), `token0` and `token1` when those public views answer, and the raw event amounts. An empty window stays empty. A missing token read leaves `tokens` null. Amounts are not USD. This does not call `getReserves`. `skip` pages the DexScreener activity list only. `get_wallet_swaps` with `chain=ethereum` still lists public explorer transactions to known Uniswap, SushiSwap, 1inch, 0x, and Paraswap routers, including failed transactions. A successful receipt with one Swap log fills pair, tokens, and amounts. Several logs in one receipt are returned as `hops` and do not pick a single pair. Failed or undecoded rows leave those fields null. Other venues stay omitted. Omit `chain` and the PulseX paths are unchanged. `get_smart_money_feed` still does not invent swaps. No new tool names. No signing, quotes, or transaction construction.

## [1.2.15] - 2026-12-13

`get_block` no longer reports 0 transactions when an RPC block header omits `transactions` or returns a non-array. The read fails with an RPC error. A multi-RPC list tries the next endpoint for that call and does not cool down the node that omitted the field. An empty `transactions` array still returns 0. A null block is still not found and does not fail over. The Ethereum `get_block` path uses the same rule. No wallet, spend-cap, or allowlist changes.

`kill_switch` and `revoke` are a sticky emergency stop. They set `enabled=false` and `killed=true` and reject that wallet's not-yet-broadcast pending proposals. `set_agent_policy` refuses `killed=false`. Clear a kill only out-of-band by editing the wallet JSON outside the process. Rejected proposals stay rejected. Execute still re-checks the live kill flag. No spend caps, allowlists, or confirm gates were added.

`get_market_overview` with `chain=ethereum` adds `defillama_derivatives`: at most eight protocol rows with a finite 24h figure. A failed read stays null and does not clear TVL. Overview chart breakdowns are not copied. The stablecoin section adds `daily`: at most the last 8 chain-total USD points. A missing point is omitted. A failed chart read leaves `daily` empty and keeps the snapshot. Per-asset chart series are not copied. Ranked Ethereum pairs, recent activity, price, and liquidity include `boosts_active` when DexScreener publishes it on the pair. A missing count is omitted on rankings and stays null on activity, price, and liquidity. Omit `chain` and PulseChain pair payloads do not add that field. `omnibridge_info` adds `failedMessageGasLimit` on an optional `messageId`. It is a public AMB view. Calldata and signature bytes are not returned. No new tool names. No signing, relay, or transaction construction. With no `ETHEREUM_*` variables set, the tool list and health output stay PulseChain-only.

## [1.2.14] - 2026-12-10
Ethereum rankings, recent activity, price, and liquidity include published DexScreener m5 volume and transaction windows, shorter price changes, pair labels, and base and quote liquidity. A missing figure is omitted on rankings and stays null on activity, price, and liquidity. `get_market_overview` fees add `revenue_24h` only when DefiLlama publishes a finite figure. It is not summed from protocol rows. `blockscout_token_overview` with `chain=ethereum` adds holder name, contract, and verification flags, plus `transfers_count`, when the explorer reports them. Omit `chain` and those fields stay off. `get_token_info` on Ethereum adds `contract_creator` and `creation_tx_hash` from the public creation record. A missing record stays null. Holder leagues include a public name and verification flag when reported. `omnibridge_info` adds `defaultLimits` for address(0), `wplsContract` on a PLS mediator, `feeManagerRewards` from `rewardAddressList`, and `tokenFactoryImage` from `tokenImage()`. An optional `messageId` adds `alreadyProcessed` from `isAlreadyProcessed` on the collected signature count. Calldata and signature bytes are not returned. `bridged_token_lookup` adds `bridgedContract` on the bridged token. Its `bridgeContract` does not replace the resolved address. pHEX and the state-fork versus bridged e* distinction are unchanged. No new tool names. No signing, relay, or transaction construction. With no `ETHEREUM_*` variables set, the tool list and health output stay PulseChain-only.
## [1.2.13] - 2026-12-10
`get_wallet_swaps` with `chain=ethereum` classifies public explorer transactions to known Uniswap, SushiSwap, 1inch, 0x, and Paraswap routers. Failed router calls stay in the list. Other venues are omitted and are not treated as zero activity. `quotes=extended` also includes Ethereum stETH. Omit `quotes` and the WETH-only list is unchanged. Ranked Ethereum pairs include published `market_cap` and `fdv` when present. `get_token_price` on Ethereum adds `price_change_m5` when DexScreener publishes it. A missing window stays null. Ethereum holder samples add `top1_share` and `top10_share` from that sample only. `get_token_info` on Ethereum adds a soft explorer verification hint (`verified`, `contract_name`, `compiler_version`, `proxy`, `implementation`) without returning SourceCode or ABI bodies. `omnibridge_info` names a known AMB `dataSelectorName`, dedupes message rows by AMB bridge address with `sharedAmbWith`, and compares request `gasLimit` to AMB `maxGasPerTx` as `gasLimitWithinMax`. Calldata and signature bytes are not returned. `bridged_token_lookup` adds `recentDays` (at most eight mediator-day spent and executed counters; not USD inflow or outflow) and, when `amount` is supplied, `calculatedFee` from the public `calculateFee` view. That fee is not collected and is not a relay. pHEX and the state-fork versus bridged e* distinction are unchanged. No new tool names. No signing, relay, or transaction construction. With no `ETHEREUM_*` variables set, the tool list and health output stay PulseChain-only.
## [1.2.12] - 2026-12-10
Ethereum rankings and recent activity include published DexScreener h1 and h6 volume, the h24 price change, and pair age. A missing figure is omitted on rankings and stays null on activity. `best_pair_price_change_h24` is the change on the pair with the largest selected metric, not a weighted average. `quotes=major`, the WETH-only default, and PulseChain paths are unchanged. `get_token_price` on Ethereum adds `fdv`, `price_native`, and the quote token when they are published. `get_token_liquidity` orders pools by published USD liquidity and sets `price_usd` only when the token is the base token. `get_token_info` on Ethereum adds `totalSupply` from RPC, or the explorer when RPC does not answer. A missing supply stays null. `get_market_overview` with `chain=ethereum` adds `defillama_bridges`: at most eight protocol rows with a finite 24h figure. A failed read stays null and does not clear TVL. `omnibridge_info` adds `allowReentrantRequests` and `owner()` on the token factory, gas-limit manager, and forwarding-rules manager when those contracts are set. `bridged_token_lookup` adds the no-arg mediator `requestGasLimit`, a raw mapping probe, interest implementation owner, and `forkLockedBalance` (`balanceOf` the home mediator on the same-address state-fork token). That balance is not the bridged e* balance. pHEX and the state-fork versus bridged e* distinction are unchanged. No new tool names. No signing, relay, or transaction construction. With no `ETHEREUM_*` variables set, the tool list and health output stay PulseChain-only.
## [1.2.11] - 2026-12-10
Optional `quotes=extended` on `get_top_tokens`, `get_top_pairs`, `get_honeypots`, `get_scam_alerts`, `get_smart_money_feed`, and `get_recent_swaps` when `chain=ethereum`. It keeps the `quotes=major` set and adds public DexScreener pools that include Ethereum WBTC. Pair addresses are deduped. Omit `quotes` and the WETH-only read is unchanged. `quotes=major` stays WETH, USDC, USDT, and DAI. `quotes` is still rejected on PulseChain. It is not a swap quote. A failed anchor is named, and a partial list is kept. `get_token_price` on Ethereum adds `price_change_h1` and `price_change_h6` when DexScreener publishes a finite figure. A missing window stays null. `get_token_safety` on Ethereum uses public DexScreener USD liquidity and pair age when they are published. A missing figure is omitted rather than scored as zero. PulseX reserves are not read. `get_market_overview` with `chain=ethereum` adds `defillama_yields`: at most eight Ethereum pools with a finite TVL and APY. A missing figure is omitted. The full yields list is not copied. A failed yields read stays null and does not clear TVL. `defillama_pulsechain_tvl` with `chain=ethereum` adds at most the last eight historical points. A failed history read leaves `daily` empty and keeps the snapshot. Omit `chain` and the PulseChain snapshot is unchanged. `omnibridge_info` compares collected message and affirmation counts with public `requiredSignatures`. A missing count stays null. Signature bytes are not returned. `bridged_token_lookup` adds the bridged token `balanceOf` the home mediator and, when Ethereum RPC is configured, `mediatorBalance` on the Ethereum mediator plus decimal shift, registration flags, and day totals on `ethereumMediatorLimits`. Those views do not invest, withdraw, or relay. pHEX and the state-fork versus bridged e* distinction are unchanged. No new tool names. No signing, relay, or transaction construction. With no `ETHEREUM_*` variables set, the tool list and health output stay PulseChain-only.
## [1.2.10] - 2026-12-10
Optional `quotes=major` on `get_top_tokens`, `get_top_pairs`, `get_honeypots`, `get_scam_alerts`, `get_smart_money_feed`, and `get_recent_swaps` when `chain=ethereum`. It adds public DexScreener pools quoted in USDC, USDT, or DAI and dedupes pair addresses. Omit `quotes` and the WETH-only read is unchanged. `quotes` is rejected on PulseChain, and on `get_recent_swaps` it cannot be combined with `pair` or `token`. It is not a swap quote. A failed anchor is named. When another anchor succeeds, the list stays and is marked partial. `get_market_overview` with `chain=ethereum` adds at most eight protocol rows with a finite 24h figure on the DEX, fees, options, and aggregator sections, plus USD stablecoin leaders with a finite Ethereum circulating figure. Chart breakdowns are not copied. A missing figure is omitted. Ethereum holder leagues, holder rank, and `blockscout_token_overview` add a supply-share sample. A missing supply or an unparsable balance leaves `share` null. `blockscout_contract_abi` with `chain=ethereum` adds EVM version, optimizer runs, and license when the explorer reports them. Omit `chain` and those fields stay off the PulseChain payload. `omnibridge_info` labels an optional `messageId` with `outcome` and, when the stored payload has the public AMB header, returns that header's selector and data length. Calldata and signature bytes are not returned. `gasLimitManagerState` reports the public default and per-selector ceilings. A zero mapping means unset, not a zero-gas transaction. `bridged_token_lookup` adds `forwarding`, `interest`, and `gasCeilings`. Those views do not invest, withdraw, or relay. pHEX and the state-fork versus bridged e* distinction are unchanged. No new tool names. No signing, relay, or transaction construction. With no `ETHEREUM_*` variables set, the tool list and health output stay PulseChain-only.
## [1.2.9] - 2026-12-10
Optional `chain=ethereum` on `get_smart_money_feed`, `get_recent_swaps`, and `get_wallet_swaps`. The feed lists public DexScreener Ethereum WETH pools above `minUsd` and does not invent swaps. Recent activity is pair volume and transaction counts, and `swaps` stays empty. Wallet history keeps public explorer transactions to known Uniswap routers, including failed ones, and does not treat other venues as zero activity. Omit `chain` and those tools stay on PulseX. `get_market_overview` with `chain=ethereum` adds separate DefiLlama sections for options notional and aggregator volume. They are not PulseX and are not `volume_24h`. `get_token_price` and `get_token_liquidity` on Ethereum include `txns_h24` when DexScreener publishes it. A missing count stays null. `omnibridge_info` adds the in-flight AMB `messageSender` and `messageSourceChainId`, and `transactionHash` on an optional `messageId`. `bridged_token_lookup` adds `nativeTokenAddress` (it does not replace the resolved address) and per-token `tokenRequestGasLimit`. pHEX and the state-fork versus bridged e* distinction are unchanged. No signing, relay, or transaction construction. With no `ETHEREUM_*` variables set, the tool list and health output stay PulseChain-only.
## [1.2.8] - 2026-12-10
Optional `chain=ethereum` on `get_market_overview` adds separate DefiLlama sections for Ethereum DEX volume, fees, and USD-pegged stablecoin circulation. PulseX `volume_24h`, pair counts, PLS price, and gainers stay empty. `get_scam_alerts` with `chain=ethereum` screens public DexScreener pools that include Ethereum WETH. It is a heuristic, not an ABI scan, not PulseX, and not a confirmed scam. A missing volume or liquidity figure is skipped. LP-burn alerts are omitted and are not treated as clean. Omit `chain` and both tools stay on their PulseChain paths. DexScreener tools still default to PulseChain. `dexscreener_boosts_latest` accepts `ranking=top`. `dexscreener_profiles_latest` accepts `feed=community_takeovers` or `feed=ads`. `dexscreener_tokens` accepts `includeOrders=true` for at most five addresses. Omit those options and the previous payloads stay the same. `omnibridge_info` adds mediator `owner()`, a `feeManager()` fallback, `gasLimitManager`, `forwardingRulesManager`, `tokenFactory`, AMB `bridgeMode`, the AMB interface version, the AMB global decimal shift, and, on an optional `messageId`, `numAffirmationsSigned`, `affirmationsSigned`, `messagesSigned`, and `messageFixed`. `bridged_token_lookup` uses the 2-arg day totals when the 1-arg views are absent, and adds `registration` plus `ethereumMediatorLimits` when Ethereum RPC is configured. The Ethereum mediator `bridgedTokenAddress` is not the PulseChain e* token. pHEX and the state-fork versus bridged e* distinction are unchanged. No signing, relay, or transaction construction. With no `ETHEREUM_*` variables set, the tool list and health output stay PulseChain-only.
## [1.2.7] - 2026-12-10
Optional `chain=ethereum` now also covers `get_top_tokens`, `get_top_pairs`, `get_honeypots`, `defillama_pulsechain_tvl`, `defillama_pulsechain_protocols`, and the DexScreener tools. Rankings and the honeypot screen use public DexScreener pools that include Ethereum WETH. They are not a full-market list and not PulseX. A missing volume or liquidity figure is omitted rather than scored as zero. DefiLlama reads use the exact chain name Ethereum. DexScreener calls that omit `chain` stay on PulseChain. A conflicting `chain` and `chainId` is rejected. Calls that omit `chain` stay on PulseChain. `omnibridge_info` adds `feeManagerMode` and, on an optional `messageId`, `messageHash` and `storedByteLength`. `bridged_token_lookup` adds `maxAvailablePerTx` and a public `getFee` view (`homeToForeign` and `foreignToHome`) for the Ethereum original. No signing, relay, or transaction construction. With no `ETHEREUM_*` variables set, the tool list and health output stay PulseChain-only.
## [1.2.6] - 2026-12-10
Optional `chain=ethereum` now also covers `get_token_history` and `get_market_overview`. History is DefiLlama daily prices and does not invent OHLC. Market overview is DefiLlama Ethereum TVL and does not invent PulseX volume or gainers. Calls that omit `chain` stay on PulseChain. `omnibridge_info` adds the bridge interface version and AMB source and destination chain ids. `bridged_token_lookup` and `get_bridge_stats` add `mediatorBalance`, which is not inflow or outflow. No signing, relay, or transaction construction. With no `ETHEREUM_*` variables set, the tool list and health output stay PulseChain-only.
## [1.2.5] - 2026-12-10
Optional `chain=ethereum` now also covers `hex_stake_summary` and `get_bridge_stats`. The HEX summary reads original HEX at the same address as pHEX and does not list bridged eHEX. Bridge stats on Ethereum are mediator balances, not inflow or outflow. Calls that omit `chain` stay on PulseChain. `omnibridge_info` adds the AMB owner, active message id, validator set, fee-manager reward, and `messageCallStatus` on an optional `messageId`. `bridged_token_lookup` adds bridged `totalSupply` and, when Ethereum RPC is configured, the mediator balance. No signing, relay, or transaction construction. With no `ETHEREUM_*` variables set, the tool list and health output stay PulseChain-only.
## [1.2.4] - 2026-12-10
Optional `chain=ethereum` now also covers `get_token_price` and `get_token_liquidity` via public DexScreener pairs. A missing pair does not invent a USD price or a zero-liquidity score. Calls that omit `chain` stay on PulseChain. `omnibridge_info` adds the AMB validator contract, deployed block, and collected signatures on an optional `messageId`. `bridged_token_lookup` adds `executionMaxPerTx`. No signing, relay, or transaction construction. With no `ETHEREUM_*` variables set, the tool list and health output stay PulseChain-only.
## [1.2.3] - 2026-12-10
Optional `chain=ethereum` now also covers `get_token_safety` and `get_holder_leagues`. Ethereum safety omits PulseX liquidity instead of scoring it as zero. Ethereum leagues use a public DexScreener price and omit tiers when that price is missing. Calls that omit `chain` stay on PulseChain. `omnibridge_info` adds AMB gas price, request gas limit, the fee-manager address, and an optional `messageId` status view. `bridged_token_lookup` adds remaining daily and execution headroom. No signing, relay, or transaction construction. With no `ETHEREUM_*` variables set, the tool list and health output stay PulseChain-only.
## [1.2.2] - 2026-12-10
Optional `chain=ethereum` now also covers `get_wallet_balances`, `check_address_risk`, `get_deployer_reputation`, `get_funding_tree`, and `get_holder_rank`. Calls that omit `chain` stay on PulseChain. `omnibridge_info` adds public AMB views. `bridged_token_lookup` adds decimal shift, daily spent and executed totals, and an optional `amount` view of `withinLimit`. No signing, relay, or transaction construction. With no `ETHEREUM_*` variables set, the tool list and health output stay PulseChain-only.
## [1.2.1] - 2026-12-10
Optional `chain=ethereum` now also covers `get_portfolio`, `get_token_allowance`, `blockscout_token_overview`, `blockscout_contract_abi`, `blockscout_address_activity`, `hex_global_state`, and `hex_stakes_for_address`. Calls that omit `chain` stay on PulseChain. `omnibridge_info` lists curated bridged-versus-state-fork pairs. `bridged_token_lookup` and `get_token_info` `crossChain=true` name the Ethereum original, the same-address state-fork copy, and the bridged e* asset, including the pHEX exception. No signing, relay, or transaction construction. With no `ETHEREUM_*` variables set, the tool list and health output stay PulseChain-only.
## [1.2.0] - 2026-12-09
Optional Ethereum mainnet research reads via `chain=ethereum` on balance, token, contract, block, transaction, gas, `estimate_gas`, and `blockscout_event_logs` (`eth_getLogs`, 5000-block cap). `read_contract` can batch up to 20 Ethereum calls through Multicall3. `get_token_info` `crossChain=true` compares a PulseChain state-fork copy, the Ethereum original, and the bridged e* asset, including pHEX, with no RPC. Research-only `omnibridge_info` and `bridged_token_lookup` read the official bridge.pulsechain.com mediators. No Ethereum or bridge signing or relay. Health includes Ethereum only when an `ETHEREUM_*` variable is set. PulseChain defaults stay the same when `chain` is omitted and `ETHEREUM_*` is unset.
## [1.1.0] - 2026-12-09
Publish-readiness housekeeping. No tool or wallet behavior change. npm metadata and `server.json` for the MCP registry, `npx -y pulsechain-mcp` install docs, explorer links follow `PULSECHAIN_EXPLORER_API`, and the `ws` high pulled in through viem is resolved.
## [1.0.15] - 2026-11-29
Removed offline g4mm4 execution and beacon endpoints (`rpc-pulsechain.g4mm4.io`, `rpc-testnet-pulsechain.g4mm4.io`). Default mainnet failover starts with official `https://rpc.pulsechain.com`, then canonical PublicNode, the legacy PublicNode host, and PulseChainStats. Testnet defaults to `https://rpc.v4.testnet.pulsechain.com`.
## [1.0.14] - 2026-11-28 — MCP TypeScript SDK **2.4.0** (node **2.1.2**). Protocol stays dual-era `2026-07-28` + `2025-11-25`.
Exact pins: `@modelcontextprotocol/server` and `@modelcontextprotocol/codemod` **2.4.0**, `@modelcontextprotocol/node` **2.1.2** (`@modelcontextprotocol/core` **2.4.0**). Tool calls reject argument objects with more than 10,000 array elements and object members combined (`maxToolInputElements`). HTTP keeps the SDK default body cap (4 MiB; batches over 100 are refused). Direct `zod` floor is **^4.6.6** (bounded arrays reject before element parsing). `hono@4.13.23` and `@hono/node-server@2.1.11` are pinned directly so the HTTP adapter does not stay on the vulnerable 1.x server package npm otherwise selects. No tool-list or wallet-model change.
## [1.0.13] - 2026-10-21 — Node.js **24.22.1** (or 22.23.4 / 26.12.1). Node 20 is unsupported. Docker image `node:24.22.1-alpine`.
## [1.0.12] - 2026-10-02
Read-only `pump_tires_coin` on chain 369. Slim counts **90** / **80** (full **105** / **95**). Phase comes from the verified token template `launched()` view. Progress is documented 200,000,000 PLS bid liquidity only when the factory exposes `plsReceived`. The platform PUMP token is not a launched coin. An address the creation-tx factory does not list is not marked graduated. Does not create, buy, or burn a coin. Meme coin, not financial advice.

## [1.0.11] - 2026-10-02
Read-only `pulsex_buy_and_burn` on chain 369. Slim counts **89** / **79** (full **104** / **94**). `running` comes from `paused()` or `enabled()` when that view exists, otherwise unknown. Dead-address PLSX is separate from buyback PLSX. Does not call `buyAndBurn` or `convertLps`. Contract read, not financial advice.

## [1.0.10] - 2026-10-02
Read-only `hex_stake_summary` for PulseChain pHEX stakes. Slim tool counts **88** (wallets-on) / **78** (research-only). Full profile **103** / **93**.

### Added

- Days left, ending-soon, approximate T-shares, principal, and a share-rate yield estimate
- Yield is labeled as an estimate and omitted when current day or share rate is missing. It is not an endStake payout, an audit, or financial advice
- pHEX and eHEX USD context from existing PulseX or DexScreener reads when both exist. No Ethereum RPC

## [1.0.9] - 2026-10-02

Liquid Loans reads now match the vault the protocol liquidates. Slim tool counts **87** (wallets-on) / **77** (research-only). Full profile **102** / **92**.

### Fixed

- Nominal ICR is PLS per USDL (`collateral * 1e20 / debt`), not a percent
- Vault collateral and debt are entire amounts (recorded plus pending redistribution). `netDebtUsdl` subtracts the USDL gas reserve
- Price prefers a simulated `fetchPrice` and falls back to `lastGoodPrice`, with the oracle status attached

### Added

- `liquid_loans_position`: compounded stability-pool USDL, LOAN stake, and claimable collateral surplus
- System snapshot adds the stability-pool share of debt, active versus default pools, fee bounds, and the lowest-ICR vault
- `debtInFront` sums entire debt of vaults with a lower nominal ICR when the active list is at most 400 and matches the sorted list

## [1.0.8] - 2026-10-02

Canonical PublicNode RPC first, Piteas allowance and quote stamps, ERC-20 `transfer_token`, Liquid Loans reads, and a slim tool profile. Slim tool counts **86** (wallets-on) / **76** (research-only). `PULSECHAIN_TOOL_PROFILE=full` restores the 15 legacy `pulsechain_*` aliases (**101** / **91**).

### Added

- `get_token_allowance` and a Piteas prepare allowance hint with unsigned `suggestedApprove` (not broadcast)
- `propose_agent_tx` `quoteReview` so unknown Piteas selectors stay reviewable, including `quoteAgeSec`
- `transfer_token` (propose only) plus explicit `USDL` / `LOAN` catalog entries (not aliases of DAI or USD)
- `liquid_loans_system` and `liquid_loans_vault` (read-only; current PLS-collateral vault, not the older PLSX trove)

### Changed

- Default RPC list starts with `https://pulsechain-rpc.publicnode.com`. The older PublicNode host stays as a fallback after a live chain-id check. JSON-RPC posts send a user agent (PublicNode returns 403 without one).
- Default tool profile is `slim`. Set `PULSECHAIN_TOOL_PROFILE=full` to register deprecated chain aliases.

## [1.0.7] - 2026-09-04

**Operator-trust cleanup + remaining review items** (PRs #18–#19). Funding an agent wallet is authorization to spend it. Version surfaces **1.0.7**. Tool counts **97** (wallets-on) / **88** (research-only).

### Highlights

| Area | Change |
|------|--------|
| **Wallet** | Removed fake caps, allowlists, confirm/MRTR write gates, and leftover display-only limit fields. Send-time blocks: kill switch, `enabled=false`, invalid address/value |
| **Default** | `AGENT_WALLET_ENABLED` unset/empty → **false** (signing is opt-in: `true` + master key) |
| **Testnet** | Official v4 explorer + PulseX subgraph defaults |
| **Tools** | Canonical `get_token_transfers`; live `eth_chainId` before sign; heuristic scores labeled not settlement-grade |
| **Packaging** | npm pack `files` includes `scripts/` |

### Added

- Canonical `get_token_transfers` (BlockScout `tokentx`); `pulsechain_token_transfers` deprecates toward it
- Live RPC `eth_chainId` check on propose/execute and on `get_rpc_health probe=true`
- Official testnet v4 explorer + PulseX subgraph defaults (`api.scan.v4.testnet.pulsechain.com`, `graph.v4.testnet.pulsechain.com`)

### Changed

- `AGENT_WALLET_ENABLED` unset/empty defaults to **false**
- npm pack ships `scripts/` (`generate-wallet-env`, `start-wallet-mcp`, `install-for-host`)
- Safety/scam/honeypot/ranking payloads include `scoreKind: heuristic_directional` and `settlementGrade: false`
- `inspect_tx_intent` reports `decodeComplete` (visibility only; never a send gate)
- `agentGuidance` is `ready` | `blocked`

### Removed

- `AGENT_WALLET_ENFORCE_LEGACY_CAPS`, `MAX_PLS_PER_TX` / `MAX_PLS_DAILY` config, and send-time allowlist / token-notional / `requireDecodableCalldata` gates
- Required `confirm=true` / MRTR elicitation on wallet writes
- HTTP + wallets requiring `AGENT_WALLET_MRTR_SECRET`
- Review/status fields that looked like remaining limits (`remainingDaily`, `legacyCapsDisplayOnly`, `capsApplied`, `proceed_with_confirm` / `refuse`)

### Unchanged

- Dual-era MCP SDK `@modelcontextprotocol/server@2.0.0` (`2026-07-28` + `2025-11-25`)
- AES-256-GCM keys; unique `AGENT_WALLET_DIR`; `kill_switch`
- Funding authorizes spend when wallets are on

### Residual honesty (not blockers)

- Multiproc is process-local; unique `AGENT_WALLET_DIR` remains the multi-instance model
- Confirm / MRTR are unused for writes (host UX only if present)
- Heuristic analytics scores are directional, not settlement-grade

## [1.0.6] - 2026-09-03

**Agent-surface, correctness, reliability, and packaging patch** on the 1.0.5 tree (PRs #3–#16). Operator-trust wallet model, dual-era MCP (`2026-07-28` + `2025-11-25`), and research-first agent install are unchanged. Version surfaces **1.0.6**. Tool counts stay **96** (wallets-on) / **87** (research-only).

### Highlights

| Area | Change |
|------|--------|
| **Agent / MCP** | Tool `annotations`; research-only omits write tools from `tools/list`; `outputSchema` on health and wallet tools |
| **Correctness** | Configured chainId (369/943) everywhere it is reported; sealed proposal `chainId`; real `policySnapshotId` on execute/settle/`sign_and_send`; machine-readable `incomplete` / `truncated` |
| **Reliability** | Explorer/subgraph HTTP 429 retry with capped Retry-After; CI ESLint + Node 20/22 + targeted coverage + docker build |
| **Wallet** | AES-GCM AAD binds wallet id + address; wallets-on `MULTIPROC_STRICT` defaults true; HTTP + wallets require MRTR secret; opt-in `AGENT_WALLET_ENFORCE_LEGACY_CAPS` |
| **Packaging** | npm pack includes `docs/` + `examples/`; unused production helpers and barrel re-exports removed |

### Added

- MCP `annotations` (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) on tool registrations; unsigned prepare tools stay read-only
- Health and wallet tools declare `outputSchema` for the existing ToolResult envelope; analytics and chain tools stay unset
- Swap/explorer pages set `incomplete`/`coverage` or `truncated`/`window` when a row cap is hit
- Opt-in `AGENT_WALLET_ENFORCE_LEGACY_CAPS` (`true`/`1`) hard-denies stored `maxPls*` / allowlists / token caps / `requireDecodableCalldata` / `allowNativeTransfers` on this process. Unset keeps operator-trust (display-only)
- AES-256-GCM private-key blobs bind `walletId` + address as AAD (`aadVersion: 1`). Legacy blobs still decrypt with no AAD; existing files are not rewritten
- npm pack ships `docs/` and `examples/` (`bin` stays `dist/index.js`)
- CI: ESLint 10 flat config, Node 20/22 test matrix, targeted coverage floors, docker image build job

### Changed

- Research-only (`AGENT_WALLET_ENABLED=false`) omits write/signing tools from `tools/list`; wallets-on still advertises 96 tools
- Legacy `pulsechain_*` chain tools stay registered but descriptions lead with `DEPRECATED:`
- Wallets-on `AGENT_WALLET_MULTIPROC_STRICT` defaults to `true` when unset/empty (`false`/`0` warn-only opt-out; research-only unset stays `false`)
- Wallets + `HTTP_TRANSPORT_PORT` require `AGENT_WALLET_MRTR_SECRET` (≥32 bytes UTF-8); stdio may use process-local HMAC
- `createServer` instructions branch on `agentWalletEnabled`; write-tool warning mentions `confirm=true` and MRTR elicitation (host UX only)

### Fixed

- Chain tools, unsigned prepare payloads, health, and `pulsechain://chain/config` report the configured id (369/943) instead of always 369; testnet with default mainnet explorer/subgraph surfaces `networkMismatch`
- `TxProposal` seals `chainId`/`network` at propose time; execute/`transfer_pls` refuse a missing or mismatched sealed chain
- `execute_agent_tx`, `sign_and_send`, and `settle_interrupted_broadcast` pass a real `policySnapshotId` (missing wallet fails closed)
- Explorer GET and PulseX subgraph POSTs retry HTTP 429 up to 2 times, honoring capped Retry-After

### Removed

- Production-dead `assertWriteAllowed` (writes still gated at register time plus confirm/MRTR)
- Unused explorer / DexScreener / DefiLlama helpers and barrel re-exports with no production callers

### Unchanged

- Operator-trust: **funding authorizes**; product default `AGENT_WALLET_ENABLED` unset → true (test-locked)
- Dual-era MCP SDK `@modelcontextprotocol/server@2.0.0`; agent install remains research-first
- Default `MAX_PLS_*` / allowlists remain display-only unless `AGENT_WALLET_ENFORCE_LEGACY_CAPS` is on

### Residual honesty (not blockers)

- Multiproc is process-local; unique `AGENT_WALLET_DIR` remains the multi-instance model
- Confirm / MRTR UX is only as strong as the host
- Empty `contractAllowlist` with enforce-on is fail-closed for contract calls (native PLS still uses `maxPls*`)

## [1.0.5] - 2026-08-28

**Correctness patch** on the 1.0.4 tree (PR #2). Operator-trust wallet model, dual-era MCP (`2026-07-28` + `2025-11-25`), and research-first agent install are unchanged. Version surfaces **1.0.5**.

### Highlights

| Area | Change |
|------|--------|
| **Wallet** | Signing uses configured chain (369/943); execute/settle/`transfer_pls` bind proposal contents; `confirm=false` declines without re-challenge; `transfer_pls` simulates before confirm |
| **Analytics** | Swap skip pagination; PulseX path start/end; bridge TVL unique-pair total; UTC calendar-day volume window; holder-rank page>1 module API |
| **Reliability** | Process-wide Piteas 10/min limiter; tool `structuredContent`; GitHub Actions CI |

### Fixed

- Wallet signing uses the configured network chain (PulseChain testnet 943 vs mainnet 369)
- Execute/settle confirmation binds proposal contents (to, value, data), not only proposal id
- Dual-path `confirm=true` still verifies echoed MRTR `requestState` intentHash
- `transfer_pls` decline happens before propose; sealed reuse binds amount as well as destination
- Proposal/wallet JSON `id` must match the filename
- `confirm=false` / MRTR reject declines instead of re-issuing a challenge
- `transfer_pls` simulates (propose) before confirm so the prompt includes review/fees
- Token-filtered swap `skip` and wallet-swap merged pagination
- Explicit PulseX paths must start/end with `tokenIn`/`tokenOut`
- Bridge TVL no longer double-counts shared stablecoin pools
- Token safety no longer double-counts ABI findings as honeypot flags
- ERC-20 transfer simulation treats ABI `false` as failure
- `get_holder_rank` honors `page` via the module API (v2 is page 1 / cursor)
- `get_wallet_balances` keeps explicit `extraTokens` ahead of core/discovery truncation
- Empty/invalid explorer timestamps no longer mark wallets as age-zero
- Expired proposals that already have a `txHash` remain settleable
- Autoload does not override host-set environment variables
- Uppercase `0X` master keys are treated as raw hex, not passphrases
- Wallet directory/files best-effort mode `0700`/`0600`

### Changed

- Tool results include `structuredContent` alongside JSON text (existing text parse still works)
- `volume_24h` / `price_change_24h` labeled as UTC calendar-day windows
- Confirm prompts disclose truncated token-movement lists
- Process-wide Piteas 10/min limiter; outer quote timeouts abort the limiter wait and HTTP (no ghost requests); 429 is not rapidly retried
- `agent_wallet_check_policy` accepts optional `walletId` for kill/enabled state

## [1.0.4] - 2026-08-05

**Read-only PHIAT + Piteas analytics** (community PR #1 + maintainer review fixes). Research tools only: no wallet, sign, prepare, or broadcast paths. Operator-trust and install model unchanged from 1.0.3.

### Highlights

| Area | Change |
|------|--------|
| **`phiat_dashboard`** | Address-first PHIAT dashboard (holders, market, transfers, safety) with bounded fast Piteas depth (4-quote sandwich) and optional adaptive mode |
| **`piteas_accumulation_plan`** | Standalone adaptive Piteas quote-depth research planner; analytical vs operational thresholds; decimal-safe ladder math |
| **Security boundary** | Tools register `write: false`; analytics call `getPiteasQuote` only; no `piteas_prepare_swap` / agent-wallet / key access |
| **Review fixes** | Keep last usable adaptive recommendation when a later round is unusable; exact threshold inclusivity aligned; constant quote `endpoint` is not freshness; `includeGasEstimate: false` strips gas fields/warnings |
| **Version surfaces** | **1.0.4** |

### Added

- `src/tools/analytics/phiat-dashboard/*`, `phiatDashboard.ts`
- `src/tools/analytics/piteas-accumulation/*`, `piteasAccumulationPlan.ts`
- Large unit suites: `tests/phiat-dashboard.test.ts`, `tests/piteas-accumulation-plan.test.ts`
- Agent guidance rows for PHIAT / accumulation research

### Unchanged

- Operator-trust wallet model, dual-era MCP, multi-RPC, agent-safe install (research-first; write-only keys; launcher)
- No hard spend-cap redesign

## [1.0.3] - 2026-08-01

**Key-install hygiene** from the v1.0.2 security review (R1–R2). Happy-path security model unchanged (write-only `.env.wallet` + launcher; research-only agent first-install). This patch only closes **off-path** messaging foot-guns.

### Highlights

| Area | Change |
|------|--------|
| **Config recovery text** | Missing/short/empty master-key `ConfigError` paths point at `generate-wallet-env.mjs` / `install-for-host --mode wallets`; **no** `console.log(randomBytes…)` recipe |
| **Env templates** | `.env.example` / `.env.lab.example` prefer write-only generation; print/paste discouraged for agents |
| **Product vs agent** | SECURITY + BOOTSTRAP one-line: product may default wallets-on; agent first-install remains research-only via BOOTSTRAP |
| **Migration** | BOOTSTRAP note: remove old inline host `AGENT_WALLET_MASTER_KEY` after moving to launcher + `.env.wallet` |
| **Version surfaces** | **1.0.3** |

### Unchanged

- Operator-trust wallet model, dual-era MCP, multi-RPC, analytics, no hard spend-cap redesign
- Recommended agent install path (research-first; write-only keys; launcher)

## [1.0.2] - 2026-07-31

**Agent-safe install path** from live Grok bootstrap feedback. Operator-trust model unchanged: funding authorizes; no hard `MAX_PLS_*` gates reintroduced.

### Highlights

| Area | Change |
|------|--------|
| **Key-safe wallets-on** | Recommended path: gitignored `.env.wallet` + `scripts/start-wallet-mcp.mjs`; host samples no longer embed `AGENT_WALLET_MASTER_KEY` |
| **Write-only key ceremony** | `scripts/generate-wallet-env.mjs` creates `.env.wallet`, refuses overwrite, never prints the key, best-effort mode 600/700 |
| **Mode fork** | Agent install default = **research-only**; wallets-on only when user asks to sign |
| **Pre/post-reload smoke** | Doctor/logs before reload; `pulsechain_health` → `agent_wallet_status` after; no custom stdio client |
| **install-for-host** | `scripts/install-for-host.mjs --host … --mode research\|wallets` — absolute paths, no secret prints |

### Added

- `scripts/lib/wallet-env.mjs`, `scripts/lib/install-for-host-core.mjs`
- `scripts/generate-wallet-env.mjs`, `scripts/install-for-host.mjs`
- Install-helper unit tests (temp dirs; key not in stdout; refuse-on-exists; research config has no master key)

### Changed

- `docs/BOOTSTRAP.md` rewrite (mode fork, Do NOT box, permissions table, install script preferred)
- Examples default to research-only; launcher documented for wallets-on
- `docs/SECURITY.md`, `examples/README.md`, agent guidance, env template comments
- Version surfaces **1.0.2**

### Unchanged

- Dual-era MCP, multi-RPC, identity catalog, OT wallet model, no product-facing hard spend caps

## [1.0.1] - 2026-07-31

**Trust-polish patch** (H1–H3 from post-1.0.0 feature review). Operator-trust model unchanged: funding authorizes; no hard `MAX_PLS_*` gates reintroduced.

### Before → after

| Area | Before (1.0.0) | After (1.0.1) |
|------|----------------|---------------|
| **H1 pair ranking** | `get_token_info` could lead with high-reserveUSD / near-zero-volume junk; `total_liquidity_usd` and PulseX links followed raw subgraph order | Pairs quality-ranked (catalog rails preferred; ghost/polluted reserves demoted); ghost rails excluded from `total_liquidity_usd`; PulseX link uses preferred ranked pair. Residual: subgraph can still be wrong — ranking is trust improvement, not an oracle |
| **H2 legacy caps** | `list_agent_wallets` / `get_agent_wallet_info` showed `maxPlsPerTx` / `maxPlsDaily` as plain numbers that looked enforceable | Every public wallet summary includes `legacyCapsDisplayOnly: true` + short note (consistent with status/propose). Caps remain display-only compatibility fields |
| **H3 PulseSwap readiness** | `quoteReady: true` with `amountInUpstream: "0"` and `amountOutUSD: "0"` looked fully ready | `quoteReady` = advisory non-zero amountOut only; `priceUsdReady` requires positive `amountOutUSD`; `executionReady` always `false`; amountIn request-echo preserved |

### Changed

- Analytics helpers: ghost-liquidity detection, catalog rail score, quality ranking, trust-worthy liquidity sum
- Wallet public `toPublic`: additive display-only markers on list/info (and all paths using `toPublic`)
- PulseSwap normalize: `priceUsdReady`, `executionReady`, `amountInUpstreamZero` + clearer note/tool description
- Version surfaces **1.0.1**

### Unchanged

- Dual-era MCP, multi-RPC, identity catalog, OT wallet model, no product-facing hard spend caps

## [1.0.0] - 2026-07-29

**First public stable major.** MCP TypeScript SDK pinned to stable **2.0.0** for the released **2026-07-28** protocol; dual-era support retained. No wallet architecture redesign. Product-facing `MAX_PLS_*` spend-cap knobs removed from examples/templates/docs.

### Highlights

| Item | Detail |
|------|--------|
| **MCP SDK** | `@modelcontextprotocol/server` / `node` / `codemod` **2.0.0** (exact pins; no beta) |
| **Protocol** | Dual-era **`dual:2026-07-28+2025-11-25`** (stdio primary; Streamable HTTP local-test only) |
| **Version** | Surfaces **1.0.0** (package, `SERVER_VERSION`, health, README, Docker, examples, env templates) |
| **Wallets** | On by default; research-only via `AGENT_WALLET_ENABLED=false`; operator-trust (funding authorizes; confirm is host-strength UX) |
| **Spend caps** | No product-facing `MAX_PLS_PER_TX` / `MAX_PLS_DAILY` knobs in examples, env templates, or operator tables |

### Changed

- Bumped MCP runtime deps from `2.0.0-beta.5` → stable **`2.0.0`** (coordinated server / node / core / codemod)
- Product docs: SDK described as **stable** for the 2026-07-28 era; dual-era client guidance retained
- **Removed product-facing `MAX_PLS_PER_TX` / `MAX_PLS_DAILY` knobs** from client MCP examples, env templates, and operator tables so new installs do not inherit fake Ethereum-style “safety” numbers
- Operator-trust honesty: **funding authorizes**; real controls are **small balances**, **master key**, **unique `AGENT_WALLET_DIR`**, and **`kill_switch`**. Optional legacy env parse remains in code for compatibility only — **not** advertised as required controls
- Public doc set: SECURITY / SECURITY_DEEP / BOOTSTRAP / AGENT_GUIDANCE / TOKEN_IDENTITY / AGGREGATORS / OPERATOR (no internal archive or readiness scaffolding in-tree)

### Unchanged

- Tool surface, operator-trust model, encryption (AES-256-GCM), multiproc ownership model
- Address-first identity (pHEX/eHEX), aggregator quote/prepare posture
- Setup path: short human README → agent `docs/BOOTSTRAP.md`

### Residual honesty (not blockers for 1.0.0)

- Confirm / MRTR UX is only as strong as the host
- Multiproc is process-local; unique `AGENT_WALLET_DIR` remains the multi-instance model
- Prices / 24h data are upstream-quality, not settlement-grade oracles
- Not recommended as multi-tenant SaaS

## [0.4.1] - 2026-07-29

Public-ready polish: active docs/examples free of lab-testing framing; package description + keywords aligned with GitHub topics; version surfaces **0.4.1**. Runtime wallets and operator-trust model unchanged.

## [0.4.0] - 2026-07-29

Public-ready docs split: essentials-only [SECURITY.md](docs/SECURITY.md) front door; optional residual detail in [SECURITY_DEEP.md](docs/SECURITY_DEEP.md). Agent setup remains [docs/BOOTSTRAP.md](docs/BOOTSTRAP.md).

## [0.3.x] - 2026-07-29

| Tag | Focus |
|-----|--------|
| **0.3.2** | Human short README + agent-first bootstrap path |
| **0.3.1** | Codex / multi-client examples polish |
| **0.3.0** | Wallets **on by default**; research-only via `AGENT_WALLET_ENABLED=false` |
## Earlier history
Development through **0.1.x–0.2.x** established the product core:
- PulseChain read-only analytics, multi-RPC, DexScreener discovery
- Dual MCP protocol support (modern + legacy era)
- Encrypted operator-trust agent wallets (AES-256-GCM; propose → confirm → execute)
- Address-first e*/p* token identity guidance (pHEX preferred-hex exception)
- Piteas / Switch quote-prepare posture (no auto-broadcast)
Intermediate private build notes were condensed for the public history.
