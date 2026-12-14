# pulsechain-mcp

MCP server for AI agents on PulseChain.

It provides chain reads, market data, and swap quotes. Encrypted agent wallets are optional. The server starts research-only (`AGENT_WALLET_ENABLED=false`) until you opt in. Optional Ethereum mainnet and OmniBridge tools are reads: they do not sign, relay, or move funds.

Agents: start at [docs/BOOTSTRAP.md](docs/BOOTSTRAP.md). Stay research-only unless the user asks to sign.

## Features

- PulseChain chain reads, market data, and token heuristics
- Swap quotes, plus swap execution when wallets are enabled
- Contract reads, ABI lookup, and unsigned transaction preparation (`read_contract`, `blockscout_contract_abi`, `prepare_transaction`)
- Encrypted agent wallets for PLS and token transfers
- Optional Ethereum mainnet research reads (no signing)
- Optional OmniBridge research reads (`omnibridge_info`, `bridged_token_lookup`; no relay or signing)

Token and safety tools are directional. They are not an audit and not financial advice.

## Security

Research-only is the default. Signing requires `AGENT_WALLET_ENABLED=true` and a master key. Do not put `AGENT_WALLET_MASTER_KEY` in host config. From a source checkout, use `scripts/start-wallet-mcp.mjs` and a gitignored `.env.wallet`. Never print or paste the master key.

When wallets are enabled:

- Funding the agent authorizes spend. There are no spend caps, allowlists, or confirm gates.
- Fund only what you accept the agent may spend, including gas. PulseChain gas often costs tens to hundreds of PLS.
- Private keys stay AES-256-GCM encrypted at rest. Tools never return them. Lose the master key and the wallets are unrecoverable.
- One process owns one `AGENT_WALLET_DIR` (default `./data/wallets`). Do not share that directory.
- With wallets on, `AGENT_WALLET_MULTIPROC_STRICT` defaults to strict when unset. `false` or `0` is warn-only. Strict mode is not a distributed lock, and a shared directory is still not safe for two writers.
- `kill_switch` and `revoke` are sticky. They set `enabled=false` and `killed=true`, and they reject that wallet's pending proposals. The agent cannot clear a kill. `set_agent_policy` refuses `killed=false`.
- Clear a kill only out of band: stop the process, edit that wallet's JSON (`policy.killed` false and `policy.enabled` true), then start again. Proposals rejected by the kill stay rejected.

Preferred order when you do sign: create the wallet, verify the address, fund value plus gas, then inspect, propose, review, and execute.

Do not set `HTTP_TRANSPORT_PORT` for stdio hosts.

## Install

Install from GitHub. Use Node.js **24.22.1**, or **22.23.4** / **26.12.1**, or a newer build on those lines. Node.js 20 is end of life and is not supported.

```bash
git clone https://github.com/DavidFeder/pulsechain-mcp.git
cd pulsechain-mcp
npm install
npm run build
```

`npm install` builds `dist/index.js`. Point the host at `node` and the absolute path to that file. Replace the path below with your clone root. Research-only (`AGENT_WALLET_ENABLED=false`).

### Claude Desktop, Cursor, and other hosts

Restart the host after saving.

- **Claude Desktop.** macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`. Windows: `%APPDATA%\Claude\claude_desktop_config.json`.
- **Cursor.** Project `.cursor/mcp.json`, or Cursor Settings → MCP.
- **Other MCP hosts.** Same `command`, `args`, and `env`.

```json
{
  "mcpServers": {
    "pulsechain-mcp": {
      "command": "node",
      "args": ["REPLACE_WITH_ABSOLUTE_PATH/dist/index.js"],
      "env": {
        "AGENT_WALLET_ENABLED": "false"
      }
    }
  }
}
```

Ask your AI agent to finish setup — [docs/BOOTSTRAP.md](docs/BOOTSTRAP.md).

### Environment

Defaults are enough for PulseChain mainnet research. Set only what you need.

| Variable | What it does |
| --- | --- |
| `PULSECHAIN_RPC_URLS` | Comma-separated RPC list. Unset uses the public mainnet endpoints, with `https://rpc.pulsechain.com` first. |
| `PULSECHAIN_RPC_URL` | Legacy single RPC. Prepended when set. |
| `PULSECHAIN_NETWORK` | `mainnet` (default) or `testnet`. |
| `PULSECHAIN_EXPLORER_API` | BlockScout-compatible explorer API. Mainnet default `https://api.scan.pulsechain.com/api`. When `PULSECHAIN_NETWORK=testnet` and this is unset, the server uses `https://api.scan.v4.testnet.pulsechain.com/api`. |
| `AGENT_WALLET_ENABLED` | `false` (default, research-only) or `true` to sign. |
| `AGENT_WALLET_MASTER_KEY` | Required only when wallets are on. Keep it out of host config. |
| `AGENT_WALLET_DIR` | Wallet files. Default `./data/wallets`. One process, one directory. |
| `AGENT_WALLET_MULTIPROC_STRICT` | Wallets on: unset means strict. `false` or `0` is warn-only. |

Ethereum variables are in [Ethereum environment](#ethereum-environment).

## Ethereum research

Optional reads. No signing, swap quotes, or wallet actions on Ethereum.

Leave `ETHEREUM_*` unset and PulseChain RPC resolution stays unchanged. An explicit `"chain": "ethereum"` call then uses the public Ethereum defaults below. Omit `chain` and the call stays on PulseChain. A `chain` value that disagrees with `chainId` is rejected.

`get_token_info` with `"crossChain": true` compares the same address without an Ethereum RPC.

### Tools

Pass `"chain": "ethereum"` on these tools.

| Group | Tools |
| --- | --- |
| Balances and chain | `get_balance`, `get_portfolio`, `get_wallet_balances`, `get_token_balance`, `get_token_allowance`, `get_token_info`, `read_contract`, `get_block`, `get_transaction`, `get_transaction_history`, `get_token_transfers`, `get_gas_price`, `estimate_gas` |
| Explorer | `blockscout_token_overview`, `blockscout_contract_abi`, `blockscout_address_activity`, `blockscout_event_logs` |
| HEX | `hex_global_state`, `hex_stakes_for_address`, `hex_stake_summary` |
| Market and safety | `get_token_price`, `get_token_liquidity`, `get_token_history`, `get_token_safety`, `get_market_overview`, `get_top_tokens`, `get_top_pairs`, `get_honeypots`, `get_holder_leagues`, `get_holder_rank`, `check_address_risk`, `get_deployer_reputation`, `get_funding_tree`, `get_bridge_stats`, `defillama_pulsechain_tvl`, `defillama_pulsechain_protocols` |
| DexScreener | `dexscreener_search`, `dexscreener_pair`, `dexscreener_token_pairs`, `dexscreener_tokens`, `dexscreener_boosts_latest`, `dexscreener_profiles_latest` |
| Activity | `get_scam_alerts`, `get_smart_money_feed`, `get_recent_swaps`, `get_wallet_swaps` |

`omnibridge_info` and `bridged_token_lookup` do not take `chain`. See [OmniBridge](#omnibridge).

### Market and safety notes

DexScreener rankings and the DexScreener tools:

- `get_top_tokens`, `get_top_pairs`, and `get_honeypots` use public DexScreener pools that include Ethereum WETH. That set is not every Ethereum market, and it is not PulseX.
- A missing figure is omitted rather than scored as zero.
- Omit `chain` and DexScreener tools stay on PulseChain.
- `ranking=top`, `feed=community_takeovers`, `feed=ads`, and `includeOrders=true` are optional. Omit them and the previous DexScreener payloads stay the same.
- `quotes=major` adds USDC, USDT, and DAI pools. `quotes=extended` adds WBTC and stETH to that set. Omit `quotes` and the WETH-only list stays. `quotes` here is a pool filter, not a swap quote.
- Ranked pairs and recent activity include h1 and h6 volume, the h24 price change, and pair age when DexScreener publishes them. A missing figure is omitted on rankings and stays null on activity.
- Ranked pairs include published `market_cap` and `fdv` when present.
- Ranked pairs, recent activity, price, and liquidity also include published m5 volume and transaction windows, shorter price changes, pair labels, and base and quote liquidity. They also include `boosts_active` when the pair publishes it. That count is not limited to the latest boosts page. A missing figure is omitted on rankings and stays null on activity, price, and liquidity. Omit `chain` and PulseChain pair payloads do not add that field.

Prices, liquidity, and safety:

- `txns_h24` on Ethereum price and liquidity stays null when DexScreener omits it.
- `get_token_price` adds `fdv`, `price_native`, the quote token, and `price_change_m5` when published.
- `get_token_liquidity` orders pools by published USD liquidity.
- `get_token_safety` uses public DexScreener liquidity and pair age when they are published. A missing figure is omitted rather than scored as zero.

DefiLlama and market overview:

- `defillama_pulsechain_tvl` and `defillama_pulsechain_protocols` read the DefiLlama chain named Ethereum.
- `defillama_pulsechain_tvl` adds at most the last 8 historical points. A failed history read leaves that list empty and keeps the snapshot.
- `get_market_overview` is DefiLlama TVL plus separate DEX volume, fees, options notional, aggregator volume, and USD stablecoin sections. PulseX `volume_24h` stays empty.
- Protocol rows are capped at eight rows that have a finite 24h figure, plus USD stablecoin leaders.
- Yield pools are capped at eight rows with a finite TVL and APY. The full list is not copied.
- The bridges section is at most eight protocol rows. A failed bridges read stays null.
- Fees add `revenue_24h` only when DefiLlama publishes a finite figure. It is not summed from protocol rows. Overview chart breakdowns are not copied.
- `get_market_overview` also adds `defillama_derivatives`: at most eight protocol rows with a finite 24h figure. A failed read stays null.
- The stablecoin section adds `daily`: at most the last 8 chain-total USD points. A failed chart read leaves `daily` empty and keeps the snapshot. Per-asset chart series are not copied.

History, HEX, holders, and activity:

- `get_token_history` is DefiLlama daily prices. It does not fill in OHLC.
- `hex_stake_summary` reads original HEX, not bridged eHEX.
- `get_token_info` adds `totalSupply` from RPC, or from the explorer when RPC does not answer. It may add a soft explorer verification hint. It does not return SourceCode or ABI bodies. It also adds `contract_creator` and `creation_tx_hash` from the public creation record. A missing record stays null and does not clear name, symbol, or supply.
- Holder samples can include a supply share. A missing supply leaves that share empty. Samples add `top1_share` and `top10_share`. Holder leagues include a public name and verification flag when the explorer reports them.
- `blockscout_token_overview` adds holder name, contract, and verification flags, plus `transfers_count`, when the explorer reports them. Omit `chain` and those fields stay off.
- `blockscout_contract_abi` adds EVM version, optimizer runs, and license when the explorer reports them.
- `get_scam_alerts` is a heuristic. It omits LP-burn alerts. That omission is not a clean bill of health.
- `get_smart_money_feed` lists WETH pools above `minUsd`. It does not invent swaps.
- `get_recent_swaps` still returns DexScreener pair activity. `swaps` is a short public window of v2 and v3 Swap logs: pair, token0, token1, and raw amounts. An empty window stays empty. A missing token read leaves tokens null. This is not USD and not `getReserves`.
- `get_wallet_swaps` keeps explorer transactions to known Uniswap, SushiSwap, 1inch, 0x, and Paraswap routers, including failed transactions. A receipt Swap log fills pair, tokens, and amounts. Failed or undecoded rows leave those null. Other venues are left out. That is not zero activity.

### OmniBridge

`omnibridge_info` and `bridged_token_lookup` do not relay or sign. Both work with PulseChain RPC alone. Ethereum mediator live fields, including the locked balance, appear only when `ETHEREUM_RPC_URLS` or `ETHEREUM_RPC_URL` is set.

`get_bridge_stats` with `"chain": "ethereum"` reads the curated balances, including `mediatorBalance`. It does not invent inflow or outflow.

#### `omnibridge_info`

Returns:

- Official bridge.pulsechain.com mediators and curated bridged-versus-state-fork pairs
- Public AMB views: confirmations, max gas, signatures, gas price, validator set, deployed block, owner, and active message id
- Request gas limit, fee-manager address, `feeManagerMode`, and its reward address
- Bridge interface version, AMB source and destination chain ids, mediator `owner()`, a `feeManager()` fallback, `gasLimitManager`, `tokenFactory`, AMB `bridgeMode`, and the AMB global decimal shift
- `allowReentrantRequests`, plus the owner of the token factory, gas-limit manager, and forwarding-rules manager when those contracts are set
- `defaultLimits` for address(0): default slots, not a token's limits and not inflow
- `wplsContract` on a PLS mediator: wrapped PLS, not an e* token
- `feeManagerRewards` from `rewardAddressList`
- `tokenFactoryImage` from `tokenImage()`: the factory template, not a bridged token

Optional `messageId` adds:

- Whether that id is stored, failed, or not stored
- `messageHash`, `storedByteLength` of a stored payload, collected signature count, and `messageCallStatus`
- `numAffirmationsSigned`, `affirmationsSigned`, `messagesSigned`, `messageFixed`, and `transactionHash`
- An `outcome` label, and the public AMB header without the calldata when the stored payload has that header
- A comparison of collected message and affirmation counts with `requiredSignatures`. A missing count stays null. Signature bytes are not returned
- A known AMB `dataSelectorName` when one matches
- Rows deduped by AMB bridge address, with `sharedAmbWith`
- `gasLimitWithinMax`, comparing request gas to AMB `maxGasPerTx`
- `alreadyProcessed` from `isAlreadyProcessed` on the collected signature count. `failedMessageGasLimit` is the public AMB view for that id. Calldata and signature bytes are not returned

`messageSender` and `messageSourceChainId` are the in-flight AMB context, not a historical sender.

#### `bridged_token_lookup`

Returns both addresses and the label **bridged via OmniBridge**.

Also returns:

- Identity notes for the same-address state-fork copy versus the e* token, including the pHEX exception. pHEX stays the preferred HEX exception
- Decimal shift, remaining daily headroom, `executionMaxPerTx`, and `maxAvailablePerTx`
- A public `getFee` view for the Ethereum original (`homeToForeign` and `foreignToHome`), bridged `totalSupply`, and an optional `amount` view of `withinLimit`
- `registration`, including `nativeTokenAddress`. That field does not replace the resolved address
- `tokenRequestGasLimit`, and `ethereumMediatorLimits` when Ethereum RPC is configured
- Public forwarding, interest, and gas-ceiling views. Those views do not invest, withdraw, or relay
- The bridged token balance of the home mediator
- When Ethereum RPC is configured: `mediatorBalance` on the Ethereum mediator, and day totals on `ethereumMediatorLimits`
- The no-arg mediator `requestGasLimit`, a raw mapping probe, and `balanceOf` the home mediator on the same-address state-fork token. That balance is not the bridged e* balance
- `recentDays`: at most eight mediator-day spent and executed counters. This is not USD inflow or outflow
- `calculatedFee` when `amount` is supplied: the public `calculateFee` view for that amount
- `bridgedContract` on the bridged token: `bridgeContract`, version, interface version, and `mintingFinished`. `bridgeContract` does not replace the resolved address

Address rules:

- The home mediator bridged-token view does not replace the resolved address.
- The Ethereum mediator `bridgedTokenAddress` is not the PulseChain e* token.
- Day totals use the 2-arg view when the 1-arg view is absent.

### Ethereum environment

| Variable | What it does |
| --- | --- |
| `ETHEREUM_RPC_URLS` | Ordered Ethereum RPC list. Unset uses `https://ethereum-rpc.publicnode.com`, then `https://ethereum.publicnode.com`, and only for an Ethereum read. |
| `ETHEREUM_RPC_URL` | Legacy single RPC. Prepended when set. |
| `ETHEREUM_EXPLORER_API` | Etherscan-compatible API. Default `https://eth.blockscout.com/api` (no key). |
| `ETHEREUM_EXPLORER_API_KEY` | Secret. Set it only if that explorer host requires a key. |

### Examples

- `get_balance` and `get_portfolio` for `0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045` with `chain` `ethereum`
- `get_token_info` for `0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39` with `crossChain` true (pHEX vs eHEX)
- `omnibridge_info`
- `bridged_token_lookup` for `0x02DcdD04e3F455D838cd1249292C58f3B79e3C3C`
- `hex_stake_summary` with `chain` `ethereum`

## If you are an AI agent

**Start here → [docs/BOOTSTRAP.md](docs/BOOTSTRAP.md)**

Ordered checklist: install → mode fork, research-first → secrets write-only if wallets → install-for-host → pre-reload doctor → user reload → post-reload smoke.

Default install intent is **research-only**. Promote to wallets-on only when the user asks to sign. Never print or paste master keys.

## Example questions

- pHEX: "Which of my pHEX stakes end in the next 30 days?" `hex_stake_summary` is a read-only estimate, not an endStake payout or financial advice. `chain` `ethereum` summarizes original HEX at the same address.
- Buy and burn: "Is PulseX buy and burn running, and how much PLSX is in the dead address?" `pulsex_buy_and_burn` is a contract read, not financial advice.
- Pump.tires: "Is this Pump.tires coin still on the curve, or has it graduated?" `pump_tires_coin` is read-only. It is a meme-coin status check, not financial advice.

## License

MIT
