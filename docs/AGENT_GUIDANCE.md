# Agent guidance — pulsechain-mcp

**Operating manual** (workflows, rules, trust). **First-time setup is not here.**

→ **Setup checklist:** [BOOTSTRAP.md](BOOTSTRAP.md) (clone → mode fork **research-first** → write-only secrets if wallets → install-for-host → pre-reload doctor → user reload → post-reload smoke).

Humans only paste an example config and ask you to finish; you follow BOOTSTRAP (agent default = research-only), then use this doc for day-to-day work.

Also available as MCP resource: **`pulsechain://guidance/ro-research`**.

---

## Install / build

Covered step-by-step in [BOOTSTRAP.md](BOOTSTRAP.md). Summary:

```bash
# Node.js 24.22.1+ (or 22.23.4+ / 26.12.1+). Not Node 20.
git clone https://github.com/DavidFeder/pulsechain-mcp.git
cd pulsechain-mcp
npm install
npm run build   # produces dist/index.js — required before any client connect
```

- Research-only entry: **`dist/index.js`** (absolute path) with `AGENT_WALLET_ENABLED=false`.
- Prefer installer: `node scripts/install-for-host.mjs --host <grok|cursor|claude|codex> --mode research|wallets`.
- Prefer dedicated wallet launcher when signing: `scripts/start-wallet-mcp.mjs` + gitignored `.env.wallet` via write-only `scripts/generate-wallet-env.mjs` (see [SECURITY.md](SECURITY.md); residual detail in [SECURITY_DEEP.md](SECURITY_DEEP.md)).
- Docker is optional packaging only — [OPERATOR.md](OPERATOR.md). Not required for IDE/CLI stdio.

---

## Client wiring

All supported hosts use **stdio** + `node` + absolute entry path. **Do not set `HTTP_TRANSPORT_PORT`** (that switches the process to HTTP-only and breaks stdio clients).

| Host | Sample | Where to put it |
|------|--------|-----------------|
| **Cursor** | [`examples/cursor_mcp_config.json`](../examples/cursor_mcp_config.json) | Project `.cursor/mcp.json` or Cursor MCP settings |
| **Claude Desktop** | [`examples/claude_desktop_config.json`](../examples/claude_desktop_config.json) | Claude `claude_desktop_config.json` |
| **Grok Build** | [`examples/grok_mcp_config.toml`](../examples/grok_mcp_config.toml) | `~/.grok/config.toml` or project `.grok/config.toml` |
| **OpenAI Codex** | [`examples/codex_mcp_config.toml`](../examples/codex_mcp_config.toml) | `~/.codex/config.toml` or project `.codex/config.toml` (trusted) |

Shipped samples are **research-only**. Prefer `scripts/install-for-host.mjs` to fill absolute paths.

### Placeholders

| Placeholder | Meaning |
|-------------|---------|
| `REPLACE_WITH_ABSOLUTE_PATH` | Clone root only (contains `package.json` + `dist/`) |

**Windows paths:** prefer forward slashes (`C:/Users/.../pulsechain-mcp`).

**Never** put a real master key in host config or chat. Write-only: `node scripts/generate-wallet-env.mjs`.

### Codex-specific notes

- Config table is **`[mcp_servers.<name>]`** (not `mcp.servers`).
- Shared by Codex CLI, IDE extension, and ChatGPT desktop Codex host.
- Optional CLI: `codex mcp add pulsechain-mcp --env KEY=VALUE -- node <ABS>/dist/index.js` — prefer the full TOML sample when many env vars are needed. **Do not** pass `AGENT_WALLET_MASTER_KEY` on the CLI.
- `startup_timeout_sec` / `tool_timeout_sec` are often needed (cold start + slow RPC/aggregator tools). Sample sets 45 / 120.
- Codex can also speak Streamable HTTP to remote MCP servers; **this product’s primary path remains local stdio** — do not enable `HTTP_TRANSPORT_PORT` on the Node process for local IDE/CLI hosts.
- After rebuild: restart Codex/extension; `codex mcp list` / in-TUI `/mcp`.

### Smoke check (any host)

**Pre-reload:** host doctor/logs only (e.g. `grok mcp doctor pulsechain-mcp`) — not tools in the install chat.  
**Post-reload:**

1. `pulsechain_health` — expect current package version and `agentWalletEnabled` matching mode  
2. `agent_wallet_status` — config flags only (never a secret)  
3. Optional: `get_rpc_health`, `get_token_balance`, `dexscreener_search`  

Full notes: [examples/README.md](../examples/README.md), [BOOTSTRAP.md](BOOTSTRAP.md).

---

## Research-only install default + wallets-on when signing

**Agent install default:** research-only (`AGENT_WALLET_ENABLED=false`, no master key in host config).

When wallets are **enabled** in the process, a master key is **required** to start. Prefer launcher + `.env.wallet`:

```bash
node scripts/generate-wallet-env.mjs
# host args → scripts/start-wallet-mcp.mjs  (no MASTER_KEY in host env)
```

| Mode | Entry / Env | Behavior |
|------|-------------|----------|
| **Research-only (install default)** | `dist/index.js` + `AGENT_WALLET_ENABLED=false` | Analytics + quotes; writes refuse |
| **Wallets on (user asked to sign)** | `start-wallet-mcp.mjs` + `.env.wallet` | Create/fund wallet → signing tools |

- Private keys stay AES-256-GCM encrypted; tools never return them.
- **Funding the agent is authorization** (operator-trust). If you fund a wallet, the agent can spend it. There are no spend caps, allowlists, or confirm gates.
- Unique `AGENT_WALLET_DIR` per process; multiproc strict recommended.
- Details: [SECURITY.md](SECURITY.md). Gas funding ranges and launcher tables: [SECURITY_DEEP.md](SECURITY_DEEP.md).

---

## Hard rules

1. **Address beats ticker** — always verify the `0x` before pricing, balancing, or swapping on a symbol.
2. **e\*** = bridged from Ethereum (legitimate). **p\*** = state-fork (typically useless) **except pHEX** (preferred PulseChain HEX).
3. **Never invent** `token_origin` or DexScreener pair rows for unknown addresses.
4. **Wallets off** means write/signing tools refuse — do not invent broadcast paths.
5. **No auto-broadcast** — quotes and prepare tools never send transactions.
6. **Keys never in chat** — private keys, master keys, mnemonics, ciphertext must not appear in tool args or operator paste.

See [TOKEN_IDENTITY.md](TOKEN_IDENTITY.md) for the full e*/p* catalog.

---

## Research workflow (read-only)

```text
pulsechain_health
  → get_rpc_health (optional probe=true sparingly)
  → identity by address: get_token_info / get_token_balance / get_portfolio
  → discovery only: dexscreener_search (honor catalog_coverage follow-ups)
  → identity market: dexscreener_token_pairs | dexscreener_pair | dexscreener_tokens
  → PHIAT dashboard: phiat_dashboard with verified tokenAddress
  → price: get_token_price by address (or DexScreener by address)
  → optional flow: get_recent_swaps (labels on catalogued sides)
```

Prefer canonical `get_*` names for chain reads; `pulsechain_*` chain tools are compatibility aliases.

**Prefer**

| Goal | Tools |
|------|--------|
| Identity | `get_token_info`, balances/portfolio, DexScreener by **address** |
| PHIAT research | `phiat_dashboard` with a verified contract address; treasury/staking labels are caller-supplied |
| PHIAT accumulation research | `piteas_accumulation_plan` with verified eUSDC/PHIAT addresses; quote curve only |
| Discovery | `dexscreener_search` only — not settlement identity |
| Ranking | `get_top_tokens` / `get_top_pairs` (origin labels when catalogued) |
| HEX stake state | `hex_global_state` / `hex_stakes_for_address` on **pHEX** (eHEX soft-fails). `hex_stake_summary` adds days left, ending-soon, approximate T-shares, and a labeled share-rate estimate (not an endStake payout or financial advice) |
| PulseX buy and burn | `pulsex_buy_and_burn` reads chain 369 only. Ask: "Is PulseX buy and burn running, and how much PLSX is in the dead address?" Contract read, not financial advice. It does not call `buyAndBurn` or `convertLps` |
| Pump.tires coin | `pump_tires_coin` reads chain 369 only. Ask: "Is this Pump.tires coin still on the curve, or has it graduated?" Read-only, meme, not financial advice. It does not create, buy, or burn a coin. The platform PUMP token is not a launched coin. Address is identity |
| Ethereum balance, portfolio, wallet, or allowance | `get_balance`, `get_portfolio`, `get_wallet_balances`, or `get_token_allowance` with `chain=ethereum`. Research only. No signing |
| Ethereum explorer or HEX stakes | `blockscout_token_overview`, `blockscout_contract_abi`, `blockscout_address_activity`, `hex_global_state`, `hex_stakes_for_address`, or `hex_stake_summary` with `chain=ethereum`. Omit `chain` on `hex_stake_summary` for PulseChain pHEX |
| Same address vs e* | `get_token_info` with `crossChain=true`. No RPC. pHEX stays the preferred HEX |
| Ethereum rankings | `get_top_tokens`, `get_top_pairs`, `get_honeypots`, or `get_scam_alerts` with `chain=ethereum`. Public DexScreener pools that include Ethereum WETH. `quotes=major` also includes USDC, USDT, and DAI. `quotes=extended` adds WBTC and stETH. Omit `quotes` for WETH only. Published h1 and h6 volume, the h24 price change, pair age, `market_cap`, and `fdv` are included when present. Pair rows also include published m5 windows, shorter price changes, labels, base and quote liquidity, and `boosts_active` when the pair publishes it. That count is not a lookup of the latest boosts page. A missing figure is omitted. Omit `chain` and PulseChain payloads do not add `boosts_active`. Not PulseX and not a full-market list. Scam alerts omit LP burns and do not treat that omission as clean |
| Ethereum DefiLlama | `defillama_pulsechain_tvl` or `defillama_pulsechain_protocols` with `chain=ethereum`. Exact chain name Ethereum. `get_market_overview` with `chain=ethereum` adds separate DEX volume, fees, options notional, aggregator volume, bridge volume, and USD stablecoin sections, plus at most eight protocol rows and USD stablecoin leaders. Fees add `revenue_24h` only when a finite figure is published. It is not summed from protocol rows. A failed bridges read stays null. It also adds a derivatives section with at most eight protocol rows. A failed derivatives read stays null. The stablecoin section adds `daily` with at most the last 8 chain-total USD points. Per-asset chart series are not copied. Omit `chain` for PulseChain |
| Ethereum flow | `get_smart_money_feed`, `get_recent_swaps`, or `get_wallet_swaps` with `chain=ethereum`. Pool activity, a short public Swap-log window (pair, tokens, raw amounts), or known Uniswap, SushiSwap, 1inch, 0x, and Paraswap router transactions. Not PulseX and not a quote. Omit `chain` for PulseX |
| OmniBridge | `omnibridge_info` for mediators, proxy status, curated bridged-versus-state-fork pairs, AMB views (validator set, owner, active message id, source and destination chain ids, `bridgeMode`, in-flight `messageSender`), bridge interface version, `feeManagerMode`, `gasLimitManager` ceilings, `tokenFactory`, and an optional `messageId` status with `messageHash`, `storedByteLength`, `outcome`, `requiredSignatures`, threshold comparisons, the public AMB header when it fits (`dataSelectorName` when known), `gasLimitWithinMax`, `sharedAmbWith` when mediators share an AMB, `messageCallStatus`, `numAffirmationsSigned`, `messageFixed`, `transactionHash`, `alreadyProcessed`, and `failedMessageGasLimit`. `defaultLimits` are the address(0) slots. `wplsContract` is wrapped PLS, not an e* token. `feeManagerRewards` and `tokenFactoryImage` are public views. Signature bytes are not returned. `allowReentrantRequests` is the public AMB flag. `bridged_token_lookup` for an e* token or its Ethereum original, remaining headroom, `maxAvailablePerTx`, the public `getFee` / `calculatedFee` views, `recentDays` mediator-day counters, bridged supply, `mediatorBalance`, the bridged token balance of the home mediator, `forkLockedBalance` on the same-address state-fork token, `mappingProbe`, `registration` including `nativeTokenAddress`, `tokenRequestGasLimit`, `forwarding`, `interest`, `gasCeilings`, Ethereum mediator day totals when Ethereum RPC is configured, `bridgedContract` on the bridged token (its `bridgeContract` does not replace the resolved address), and an optional `amount` limit view. Label is **bridged via OmniBridge**. pHEX stays the preferred HEX exception. No relay or signing. PulseChain RPC is enough |

### Ethereum and OmniBridge (research-only)

These calls do not sign, prepare, quote, or relay. Omit `chain` and the PulseChain call is unchanged. `ETHEREUM_*` is not required for normal PulseChain use. Leave it unset and health stays PulseChain-only. A `chain=ethereum` read then uses the public Ethereum RPC and explorer defaults.

```text
get_balance for 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045 with chain=ethereum
get_token_info for 0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39 with crossChain=true
omnibridge_info
bridged_token_lookup for 0x02DcdD04e3F455D838cd1249292C58f3B79e3C3C
```

- Ethereum balance, portfolio, wallet discovery, or ERC-20: `get_balance`, `get_portfolio`, `get_wallet_balances`, `get_token_balance`, `get_token_allowance`, or `get_token_info` with `chain=ethereum`. Portfolio and wallet defaults are the Ethereum originals, not the PulseChain e* list. `check_address_risk`, `get_deployer_reputation`, `get_funding_tree`, `get_holder_rank`, `get_token_safety`, `get_holder_leagues`, `get_token_price`, `get_token_liquidity`, and `get_bridge_stats` also accept `chain=ethereum`. Price and liquidity use public DexScreener pairs. A missing pair does not invent a USD price or a zero-liquidity score. Safety omits PulseX liquidity instead of scoring it as zero. Leagues use a public DexScreener price and omit tiers when that price is missing. `get_bridge_stats` on Ethereum reads curated mediator balances, including `mediatorBalance`, and does not invent inflow or outflow. `get_token_history` on Ethereum returns DefiLlama daily prices and does not invent OHLC. `get_market_overview` on Ethereum returns DefiLlama TVL plus separate DEX volume, fees, options notional, aggregator volume, and USD stablecoin sections, with at most eight protocol rows and USD stablecoin leaders. PulseX `volume_24h` and gainers stay empty. Ethereum holder leagues and holder rank add a supply-share sample. A missing supply leaves the share null. `get_top_tokens`, `get_top_pairs`, `get_honeypots`, and `get_scam_alerts` on Ethereum use public DexScreener pools that include Ethereum WETH and omit a missing figure instead of scoring it as zero. `quotes=major` also includes USDC, USDT, and DAI. Omit `quotes` for the WETH-only list. `quotes` is not a swap quote. Scam alerts omit LP burns and do not treat that omission as clean. `defillama_pulsechain_tvl` and `defillama_pulsechain_protocols` on Ethereum use the exact DefiLlama name Ethereum. DexScreener tools accept `chain=ethereum` and stay on PulseChain when `chain` is omitted. `ranking=top`, `feed=community_takeovers`, `feed=ads`, and `includeOrders=true` are optional. Omit them and the previous payloads stay the same. `get_smart_money_feed`, `get_recent_swaps`, and `get_wallet_swaps` also accept `chain=ethereum`. `get_smart_money_feed` uses public DexScreener pair activity and does not invent swap rows. `get_recent_swaps` adds a short public Swap-log window (pair, tokens, and raw amounts) and leaves that list empty when the window has no logs. `get_wallet_swaps` keeps known Uniswap, SushiSwap, 1inch, 0x, and Paraswap router transactions from the public explorer, including failed ones, and fills pair, tokens, and amounts when a receipt has one Swap log. PulseChain known-contract labels are not applied. `quotes=extended` adds WBTC and stETH to the major DexScreener set. `get_token_price` adds `price_change_m5` when published. Holder samples add `top1_share` and `top10_share`. `get_token_info` adds a soft explorer verification hint without returning SourceCode or ABI bodies. `get_token_safety` uses published DexScreener liquidity and pair age and omits a missing figure. `get_market_overview` adds at most eight Ethereum yield pools. `defillama_pulsechain_tvl` adds at most the last eight historical points and keeps the snapshot when that read fails.
- Explorer metadata: `blockscout_token_overview`, `blockscout_contract_abi`, and `blockscout_address_activity` with `chain=ethereum` use `ETHEREUM_EXPLORER_API` (default `https://eth.blockscout.com/api`). The token overview adds a supply-share sample with `top1_share` and `top10_share`, plus holder name, contract, and verification flags and `transfers_count` when the explorer reports them. The ABI adds EVM version, optimizer runs, and license when reported. Omit `chain` and those extra fields stay off.
- Ethereum HEX stakes: `hex_global_state`, `hex_stakes_for_address`, and `hex_stake_summary` with `chain=ethereum` read the original HEX contract (the same address as pHEX). eHEX still has no stake views. Omit `chain` and `hex_stake_summary` stays PulseChain pHEX. A missing DexScreener HEX pair does not invent a USD price.
- Same address on both chains: `get_token_info` with `crossChain=true`. It names the classification, the state-fork copy, the bridged e* asset, and the pHEX exception. No RPC.
- Bridge status: `omnibridge_info` (mediators, curated pairs, public AMB confirmations / max gas / signatures / gas price / validator set / deployed block / owner / active message id / source and destination chain ids / `bridgeMode`, bridge interface version, `feeManagerMode`, `gasLimitManager` ceilings, `tokenFactory`, and optional `messageId` with `messageHash`, `storedByteLength`, `outcome`, the public AMB header when it fits including `dataSelectorName` when known, `gasLimitWithinMax`, `sharedAmbWith`, `messageCallStatus`, `numAffirmationsSigned`, `messageFixed`, and `transactionHash`). `messageSender` is the in-flight context, not a historical sender. A zero gas-limit mapping means unset, not a zero-gas transaction. Counterpart: `bridged_token_lookup` (both addresses, label **bridged via OmniBridge**, state-fork vs e* notes, decimal shift, remaining headroom, `executionMaxPerTx`, `maxAvailablePerTx`, public `getFee` / `calculatedFee` for the Ethereum original, `recentDays` mediator-day counters, bridged `totalSupply`, `mediatorBalance`, `registration` including `nativeTokenAddress`, `tokenRequestGasLimit`, `forwarding`, `interest`, and `gasCeilings`). Optional `amount` checks `withinLimit` as a view and can populate `calculatedFee`. Those extra views do not invest, withdraw, or relay. The Ethereum mediator `bridgedTokenAddress` is not the PulseChain e* token. Optional `messageId` also reports `requiredSignatures` and whether the collected counts meet it. A missing count stays null. Signature bytes are not returned. `bridged_token_lookup` also reports the bridged token balance of the home mediator and, when Ethereum RPC is configured, `mediatorBalance` plus day totals on the Ethereum mediator. If Ethereum RPC is not configured, the payload says so and still returns the PulseChain side. No relay and no signing.
- Logs: `blockscout_event_logs` with `chain=ethereum` is `eth_getLogs` (max 5000 blocks, max 200 logs). `get_gas_price` with `chain=ethereum` includes a short fee history (1–10 blocks). `estimate_gas` with `chain=ethereum` does not send.

`phiat_dashboard` is research-only. It reports aggregate and primary-pair market values separately, with source/timestamp labels. Liquidity reliability thresholds are critical below $10,000, high below $50,000, medium below $250,000, and low at or above $250,000.

`piteas_accumulation_plan` is also research-only. It calls Piteas quote data only, keeps independent same-state quote comparisons separate from cumulative sequential estimates, and does not prepare calldata or use agent-wallet tools.

---

## Swap workflow (no auto-send)

```text
quote (piteas_quote preferred keyless)
  → prepare (piteas_prepare_swap with owner | switch_prepare_swap)
  → if allowance is short, propose suggestedApprove (separate tx)
  → propose_agent_tx with quoteReview: proposalQuoteReview
  → review reviewSummary.aggregatorQuote + quoteAgeSec + safetyHints
  → execute_agent_tx
```

| Step | Rule |
|------|------|
| Quote | Prefer **`piteas_quote`** (keyless). **`switch_quote`** needs operator `SWITCH_API_KEY`. Neither is a best-price oracle. |
| Prepare | Builds reviewable `to` / `data` / `value` and `proposalQuoteReview`. ERC-20 sells with `owner` also return an allowance hint. **Does not broadcast.** |
| Propose | Pass `quoteReview`. Read **`reviewSummary`**, including `aggregatorQuote` when the router selector is unknown. |
| Execute | `agentGuidance` `ready` means the wallet can sign (not killed/disabled/invalid). Funding authorizes the spend. |

Details: [AGGREGATORS.md](AGGREGATORS.md). Wallets: [SECURITY.md](SECURITY.md).

---

## Stale-quote rule

- Aggregator quotes **expire quickly** (Switch ~10s cache; Piteas also documents re-quote before send).
- If time passes, the market moves, prepare fails, or `quoteReady` is false → **re-quote**, then prepare again.
- Never reuse old calldata for a later execute.
- `quoteReady` / prepare success ≠ permission to broadcast without review.

---

## Kill switch

When wallets are enabled and something looks wrong (wrong destination, runaway agent, compromise suspicion):

1. Call **`kill_switch`** (or `revoke`).
2. Expect wallet `enabled=false`, `killed=true`. Pending proposals for that wallet are rejected and stay rejected if the kill is later cleared.
3. The agent cannot undo this. `set_agent_policy` with `killed=false` is refused. An operator clears the kill only out-of-band: stop the process, edit the wallet JSON (`policy.killed` false and `policy.enabled` true), start again. There is no MCP tool that clears a kill.
4. Funding is the spend authorization. Kill switch is the emergency stop. There are no spend caps, allowlists, or confirm gates.

---

## Operator-trust (when wallets on)

- **Funding the agent is authorization.** There are no spend caps or allowlists.
- Prefer order once funded: **native transfer → approve/token → swap-class**.
- Separate **value**, **gas cost (PLS)**, and **total PLS available**.

Security essentials: [SECURITY.md](SECURITY.md). Residual detail: [SECURITY_DEEP.md](SECURITY_DEEP.md).

---

## Trust / noise caveats

| Signal | Treat as |
|--------|----------|
| On-chain reads by **address**, catalog origin labels, `pulsechain_health` | High confidence when tools succeed |
| Aggregator quotes, gas estimates, USD notionals | Advisory — re-check before send; re-quote if stale |
| DexScreener **search by ticker**, scam/safety/honeypot scores, pair ranking | Heuristic / directional only — **not** settlement-grade; never settle identity or risk on a score alone |
| Funding a wallet | Authorization to spend that balance |

**Best tools for careful work:** address-first `get_token_info` / balances / DexScreener-by-address; `piteas_quote` + prepare for swaps; `hex_global_state` only on **pHEX** for stake global state.

---

## Identity rules (summary)

- Always settle on **contract address**, not symbol.
- **pHEX** is the preferred PulseChain HEX; **eHEX** is bridged — do not mix stakes/global state tools casually. `get_token_info` with `crossChain=true` states that exception.
- **pDAI** (state-fork) ≠ bridged DAI. Use `bridged_token_lookup` for the OmniBridge pair. See [TOKEN_IDENTITY.md](TOKEN_IDENTITY.md) and bridge.pulsechain.com.

---

## Related

| Doc | Topic |
|-----|--------|
| [BOOTSTRAP.md](BOOTSTRAP.md) | **First-time setup checklist** |
| [README.md](README.md) (docs map) | Doc index after bootstrap |
| [SECURITY.md](SECURITY.md) | Essentials (first-run) |
| [SECURITY_DEEP.md](SECURITY_DEEP.md) | Optional residual detail |
| [TOKEN_IDENTITY.md](TOKEN_IDENTITY.md) | Full e*/p* + traps |
| [AGGREGATORS.md](AGGREGATORS.md) | Piteas / Switch |
| [OPERATOR.md](OPERATOR.md) | Env, multi-RPC, Docker |
| [../examples/README.md](../examples/README.md) | Client samples |
