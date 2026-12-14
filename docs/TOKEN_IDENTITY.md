# Token identity — PulseChain e*/p* and traps

**Address identity always beats ticker.** Symbol search is discovery-only.

PulseChain is a **full-state fork of Ethereum**. Many contracts exist at the **same address** as on Ethereum but are **PRC-20 on chain 369**, not Ethereum ERC-20s. Separately, assets can be **bridged** via [bridge.pulsechain.com](https://bridge.pulsechain.com) onto **new** addresses.

---

## Community e* / p* naming

| Prefix | Meaning | Guidance |
|--------|---------|----------|
| **e\*** | Bridged from Ethereum | Legitimate (eHEX, eUSDC, eUSDT, eWBTC, …) |
| **p\*** | State-fork copy | **Typically useless** (pDAI, pWBTC, …) |
| **Exception** | **pHEX** `0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39` | Preferred HEX on PulseChain (state-fork but **not** “typically useless”) |

---

## High-confusion pairs

| Asset | Bridged (real path) | State fork | Symbol rules |
|-------|---------------------|------------|--------------|
| **DAI** | `0xefD7…F305` (~$1) | `0x6B17…1d0F` (**pDAI**, not $1) | `DAI` → bridged; `PDAI` / `FORK_DAI` → fork |
| **HEX** | `0x57fd…D225` (**eHEX**) | `0x2b59…eb39` (**pHEX** / `HEX`, preferred) | `HEX` / `PHEX` → pHEX; `EHEX` → eHEX |
| **USDC** | `0x15D3…1f07` (**eUSDC**) | — | `USDC` / `EUSDC` → eUSDC |
| **USDT** | `0x0Cb6…1A2f` (**eUSDT**) | `0xdAC1…1ec7` (forked) | `USDT` / `EUSDT` → eUSDT; `FUSDT` → fork |
| **WBTC** | `0xb17D…5cA1` (**eWBTC**) | `0x2260…C599` (**pWBTC**) | `WBTC` / `EWBTC` → eWBTC; `PWBTC` → fork |
| **WETH** | `0x02Dc…3C3C` | `0xC02a…6Cc2` (forked) | `WETH` → bridged; `FWETH` → fork |

Bridged stables (DAI / eUSDC / eUSDT) are the dollar-oriented assets. Forked “stables” and pWBTC are not.

**Agents must never confuse:** pHEX vs eHEX; bridged DAI vs pDAI; eUSDC vs spoof “USDC” tickers; USDL vs bridged DAI.

## Liquid Loans symbols

| Symbol | Address | Rule |
|--------|---------|------|
| **USDL** | `0x0dEEd1486bc52aA0d3E6f8849cEC5adD6598A162` | Explicit only. Not DAI, not USD, not eUSDC. |
| **LOAN** | `0x9159f1D2a9f51998Fc9Ab03fbd8f265ab14A1b3B` | Explicit only. Not a stablecoin. |

They are catalog entries, not core-portfolio defaults, and they have no silent aliases.

`liquid_loans_system`, `liquid_loans_vault`, and `liquid_loans_position` are mainnet read-only tools for the current PLS-collateral vault. They are not the older PLSX TroveManager.

- ICR and TCR are percents (`1e18` = 100%).
- Nominal ICR is `collateral * 1e20 / debt`. The tools report PLS per USDL, not a percent.
- `debtUsdl` is entire composite debt (recorded plus pending redistribution) and includes the 200 USDL gas reserve. `netDebtUsdl` subtracts that reserve.
- `fetchPrice` is an `eth_call` simulation, not a transaction.
- The liquidation field is advisory. `debtInFront` sums entire debt of vaults with a lower nominal ICR when the list is at most 400 vaults and matches the sorted list. It is not a redemption quote.
- These tools do not open, adjust, redeem, or liquidate.

---

## DexScreener usage

| Tool | Role |
|------|------|
| `dexscreener_search` | **Discovery only** — tickers spoof easily |
| `dexscreener_pair` / `dexscreener_token_pairs` / `dexscreener_tokens` | **Identity** by address |

- Honor `catalog_coverage` and `recommended_address_followups` when search is empty or spoof-dominated.
- Catalog origin labels attach **only** for known addresses — never invented for unknowns.
- Fail-soft on upstream errors/rate limits (~60/min on some routes).

Known major pair addresses (catalog follow-ups for `dexscreener_pair` only — not invented search rows) include eUSDC/bridged-DAI, eUSDT, and eHEX majors; re-check live when routing capital.

---

## Tool labeling

When a catalogued address appears, tools may attach:

- `display_symbol`, `token_origin`
- `identity_note` / `warning`
- pair-side `token0/1_display_symbol` + origin

Resource: `pulsechain://tokens/core` embeds dual-DAI and token-origin guidance.

**Catalog is incomplete by design** — unknown symbols still require address verification.

---

## Same address on Ethereum (optional research)

`chain=ethereum` reads Ethereum mainnet (chain 1) on `get_balance`, `get_portfolio`, `get_wallet_balances`, `get_token_balance`, `get_token_allowance`, `get_token_info`, `read_contract`, `get_block`, `get_transaction`, `get_transaction_history`, `get_token_transfers`, `get_gas_price`, `estimate_gas`, `blockscout_token_overview`, `blockscout_contract_abi`, `blockscout_address_activity`, `blockscout_event_logs`, `hex_global_state`, `hex_stakes_for_address`, `hex_stake_summary`, `get_bridge_stats`, `check_address_risk`, `get_deployer_reputation`, `get_funding_tree`, `get_holder_rank`, `get_token_safety`, `get_holder_leagues`, `get_token_price`, `get_token_liquidity`, `get_token_history`, `get_market_overview`, `get_top_tokens`, `get_top_pairs`, `get_honeypots`, `get_scam_alerts`, `get_smart_money_feed`, `get_recent_swaps`, `get_wallet_swaps`, `defillama_pulsechain_tvl`, `defillama_pulsechain_protocols`, and the DexScreener tools. It does not sign. PulseChain calls that omit `chain` are unchanged, including symbol rules below. `ETHEREUM_*` is not required for those PulseChain calls. Ethereum holder leagues reject PLS, WPLS, PLSX, and INC.

| Ask | Tool |
|-----|------|
| Ethereum balance, portfolio, or discovered wallet | `get_balance`, `get_portfolio`, or `get_wallet_balances` with `chain=ethereum` |
| Ethereum allowance | `get_token_allowance` with `chain=ethereum` |
| Ethereum explorer metadata or ABI | `blockscout_token_overview`, `blockscout_contract_abi`, `blockscout_address_activity` with `chain=ethereum` |
| Ethereum HEX stakes | `hex_global_state`, `hex_stakes_for_address`, or `hex_stake_summary` with `chain=ethereum` (same address as pHEX, not eHEX) |
| Same address, state-fork vs e* | `get_token_info` with `crossChain=true` (no RPC). Example: `0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39` |
| Address risk, deployer, funding, or holder rank | `check_address_risk`, `get_deployer_reputation`, `get_funding_tree`, or `get_holder_rank` with `chain=ethereum` |
| Heuristic safety or holder leagues | `get_token_safety` or `get_holder_leagues` with `chain=ethereum` |
| Ethereum WETH-pool rankings, honeypot screen, or scam heuristic | `get_top_tokens`, `get_top_pairs`, `get_honeypots`, or `get_scam_alerts` with `chain=ethereum`. `quotes=major` also includes USDC, USDT, and DAI. `quotes=extended` adds WBTC and stETH. Ranked pairs include published h1 and h6 volume, the h24 price change, pair age, `market_cap`, `fdv`, m5 windows, labels, and base and quote liquidity when published |
| Ethereum DefiLlama TVL or protocols | `defillama_pulsechain_tvl` or `defillama_pulsechain_protocols` with `chain=ethereum` |
| DexScreener on Ethereum | any `dexscreener_*` tool with `chain=ethereum` |
| Official bridge mediators, pairs, AMB views, or a message id | `omnibridge_info` |
| Bridged counterpart and limit view | `bridged_token_lookup` — both addresses, the label **bridged via OmniBridge**, state-fork vs e* notes, and optional `amount` |

`get_token_info` with `crossChain=true` reports `classification`, the PulseChain state-fork copy, any known bridged e* counterpart, and the pHEX preferred-HEX exception. It does not call an RPC, so it still works when only one chain is configured. `omnibridge_info` lists mediators, the curated pairs, public AMB views (including the validator set, owner, active message id, source and destination chain ids, and `feeManagerMode`), and an optional `messageId` status with `messageHash`, `storedByteLength`, collected signatures, `messageCallStatus`, `transactionHash`, and `failedMessageGasLimit`. Signature bytes are not returned. `messageSender` is the in-flight context, not a historical sender. `bridged_token_lookup` reads the PulseChain home mediator and returns the same three-way identity, plus decimal shift, daily spent/executed totals, remaining headroom, `nativeTokenAddress` (it does not replace the resolved address), `tokenRequestGasLimit`, `executionMaxPerTx`, `maxAvailablePerTx`, a public `getFee` view (`homeToForeign` and `foreignToHome`), bridged `totalSupply`, and `mediatorBalance`. Pass `amount` to view `withinLimit` without sending anything. If Ethereum RPC is not configured, they still return and say so. They do not relay or sign. `get_bridge_stats` with `chain=ethereum` reads the curated mediator balances, including `mediatorBalance`, and leaves inflow and outflow null. `get_token_history` with `chain=ethereum` returns DefiLlama daily prices and does not invent OHLC. `get_market_overview` with `chain=ethereum` returns DefiLlama TVL plus separate DEX volume, fees, options notional, aggregator volume, and USD stablecoin sections, and does not fill PulseX `volume_24h`. `get_scam_alerts` with `chain=ethereum` is a DexScreener WETH-pool heuristic. It omits LP-burn alerts and does not treat that omission as clean. `quotes=major` also screens USDC, USDT, and DAI pools. Omit `quotes` for WETH only. `get_top_tokens`, `get_top_pairs`, and `get_honeypots` with `chain=ethereum` use public DexScreener pools that include Ethereum WETH. On PulseChain that same address is the state-fork copy, not bridged WETH. A missing figure is omitted. `omnibridge_info` can label a stored message `outcome`, compare collected counts with `requiredSignatures`, and decode the public AMB header without returning calldata or signature bytes. `bridged_token_lookup` can report forwarding, interest, gas ceilings, the bridged token balance of the home mediator, and, when Ethereum RPC is configured, `mediatorBalance` plus day totals on the Ethereum mediator. Those views do not relay. `quotes=extended` adds WBTC and stETH to the major DexScreener set. Omit `quotes` for WETH only. `get_wallet_swaps` with `chain=ethereum` keeps known Uniswap, SushiSwap, 1inch, 0x, and Paraswap router transactions. `get_token_price` adds `price_change_m5` when published. Holder samples add `top1_share` and `top10_share`. `get_token_info` adds a soft explorer verification hint without returning SourceCode or ABI bodies. `get_token_safety` with `chain=ethereum` uses published DexScreener liquidity and pair age and omits a missing figure. `get_market_overview` with `chain=ethereum` also lists at most eight yield pools. `defillama_pulsechain_tvl` with `chain=ethereum` adds at most the last 8 historical points. `defillama_pulsechain_tvl` and `defillama_pulsechain_protocols` with `chain=ethereum` use the exact DefiLlama name Ethereum. DexScreener tools accept `chain=ethereum` and stay on PulseChain when `chain` is omitted. `omnibridge_info` can name a known AMB `dataSelectorName`, dedupe message rows with `sharedAmbWith`, and compare request gas to `maxGasPerTx`. `bridged_token_lookup` can report `recentDays` mediator-day counters and `calculatedFee` when `amount` is supplied. `omnibridge_info` also reports `defaultLimits`, `wplsContract` (wrapped PLS, not an e* token), `feeManagerRewards`, `tokenFactoryImage`, and `alreadyProcessed` on an optional message id. `bridged_token_lookup` adds `bridgedContract` on the bridged token. Its `bridgeContract` does not replace the resolved address. pHEX stays the preferred HEX exception. Those views do not relay.

When both chains are in play, the same `0x` is not the same asset:

| Ethereum original | PulseChain same address | PulseChain bridged (different address) |
|-------------------|-------------------------|----------------------------------------|
| DAI `0x6B17…` | pDAI (state-fork, not $1) | bridged DAI `0xefD7…` (`DAI`) |
| HEX `0x2b59…` | **pHEX** (preferred HEX exception) | eHEX `0x57fd…` |
| USDT `0xdAC1…` | forked USDT | eUSDT `0x0Cb6…` |
| USDC `0xA0b8…` | state-fork copy, not eUSDC | eUSDC `0x15D3…` |
| WETH `0xC02a…` | forked WETH | bridged WETH `0x02Dc…` |
| WBTC `0x2260…` | pWBTC (typically useless) | eWBTC `0xb17D…` |

On Ethereum, symbols `DAI`, `HEX`, `USDC`, `USDT`, `WETH`, and `WBTC` resolve to those originals. `e*` and `p*` names stay PulseChain-only. `e*` is still bridged (legitimate). `p*` is still the state-fork copy (typically useless), except **pHEX**. Pass the PulseChain e* address or the Ethereum original to `bridged_token_lookup` when you need the other side.

---

## HEX stake tools

| Tool | pHEX | eHEX |
|------|------|------|
| `hex_global_state` | On-chain globals | Soft-fail (ERC-20 only, not stake contract) |
| `hex_stakes_for_address` | stakeCount / stakeLists | Soft-fail / non-stake |
| `hex_stake_summary` | Days left, ending-soon, share-rate estimate. Omit `chain` for this column | Not included. `chain=ethereum` reads original HEX, not eHEX |

pHEX is stakeable state-fork HEX. eHEX is bridged ERC-20 exposure without those stake views.
