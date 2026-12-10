# pulsechain-mcp

[![npm version](https://img.shields.io/npm/v/pulsechain-mcp)](https://www.npmjs.com/package/pulsechain-mcp)

An MCP server that lets AI agents work with **PulseChain** and encrypted agent wallets.

You can give your AI agent its own PLS and other tokens in a local wallet it controls.

Sending PLS and swaps on PulseX/Piteas have been successful.

## Features

- PulseChain data and market research
- Smart contract reviews and creation
- Swap quotes/prices and executions
- Encrypted agent wallets — send PLS and other tokens to a wallet your agent can control
- Optional Ethereum mainnet research reads (no signing)
- Optional OmniBridge research reads (`omnibridge_info`, `bridged_token_lookup`; no relay or signing)

## Security

- AI Agent starts with zero PLS and is in "Research Only Mode" until you fund it's wallet. Sending PLS to your agent is optional, if you do be smart and start small.
- Kill switch command can disable the wallet
- Encrypted keys at rest (AES-256-GCM)
- Unique wallet directory per process
- Don't give your agent more coins than you are willing to lose, agents make mistakes just like humans

## Install

Research-only until you set `AGENT_WALLET_ENABLED=true`. The published package is `npx -y pulsechain-mcp` (no clone). Node.js **24.22.1** (or **22.23.4** / **26.12.1**, or a newer build on those lines). Node.js 20 is end of life.

### Claude Desktop

macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`  
Windows: `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "pulsechain-mcp": {
      "command": "npx",
      "args": ["-y", "pulsechain-mcp"],
      "env": {
        "AGENT_WALLET_ENABLED": "false"
      }
    }
  }
}
```

Restart Claude Desktop after saving.

### Cursor

Project `.cursor/mcp.json`, or Cursor Settings → MCP:

```json
{
  "mcpServers": {
    "pulsechain-mcp": {
      "command": "npx",
      "args": ["-y", "pulsechain-mcp"],
      "env": {
        "AGENT_WALLET_ENABLED": "false"
      }
    }
  }
}
```

### Generic MCP client

```json
{
  "command": "npx",
  "args": ["-y", "pulsechain-mcp"],
  "env": {
    "AGENT_WALLET_ENABLED": "false"
  }
}
```

### Environment

Defaults are enough for mainnet research. Add only the variables you need to the `env` object above.

| Variable | What it does |
| --- | --- |
| `PULSECHAIN_RPC_URLS` | Comma-separated RPC list. Unset uses the public mainnet endpoints. |
| `PULSECHAIN_RPC_URL` | Legacy single RPC. Prepended when set. |
| `PULSECHAIN_NETWORK` | `mainnet` (default) or `testnet`. |
| `PULSECHAIN_EXPLORER_API` | BlockScout-compatible explorer API. Mainnet default `https://api.scan.pulsechain.com/api`. When `PULSECHAIN_NETWORK=testnet` and this is unset, the server uses `https://api.scan.v4.testnet.pulsechain.com/api`. |
| `AGENT_WALLET_ENABLED` | `false` (default, research-only) or `true` to sign. |
| `AGENT_WALLET_MASTER_KEY` | Required only when wallets are on. Do not put it in host config. From a source checkout, use `scripts/start-wallet-mcp.mjs` and a gitignored `.env.wallet`. |
| `AGENT_WALLET_DIR` | Wallet files. Default `./data/wallets`. One process, one directory. |

### Ethereum research (optional)

Reads only. No signing, quotes, or wallet actions on Ethereum. Leave these unset and PulseChain stays the only chain the defaults touch. Pass `"chain": "ethereum"` on `get_balance`, `get_portfolio`, `get_wallet_balances`, `get_token_balance`, `get_token_allowance`, `get_token_info`, `read_contract`, `get_block`, `get_transaction`, `get_transaction_history`, `get_token_transfers`, `get_gas_price`, `estimate_gas`, `blockscout_token_overview`, `blockscout_contract_abi`, `blockscout_address_activity`, `blockscout_event_logs`, `hex_global_state`, `hex_stakes_for_address`, `hex_stake_summary`, `get_bridge_stats`, `check_address_risk`, `get_deployer_reputation`, `get_funding_tree`, `get_holder_rank`, `get_token_safety`, `get_holder_leagues`, `get_token_price`, `get_token_liquidity`, `get_token_history`, `get_market_overview`, `get_top_tokens`, `get_top_pairs`, `get_honeypots`, `defillama_pulsechain_tvl`, `defillama_pulsechain_protocols`, `dexscreener_search`, `dexscreener_pair`, `dexscreener_token_pairs`, `dexscreener_tokens`, `dexscreener_boosts_latest`, `dexscreener_profiles_latest`, `get_scam_alerts`, `get_smart_money_feed`, `get_recent_swaps`, and `get_wallet_swaps`. `get_token_info` with `"crossChain": true` compares the same address without an RPC. Omit `chain` and the call stays on PulseChain.

Example prompts: `get_balance` for `0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045` with `chain` `ethereum`. `get_portfolio` for that address with `chain` `ethereum`. `get_token_info` for `0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39` with `crossChain` true (pHEX vs eHEX). `omnibridge_info`. `bridged_token_lookup` for `0x02DcdD04e3F455D838cd1249292C58f3B79e3C3C`. `hex_stake_summary` with `chain` `ethereum`.

`omnibridge_info` lists the official bridge.pulsechain.com mediators, curated bridged-versus-state-fork pairs, and public AMB views (confirmations, max gas, signatures, gas price, validator set, deployed block, owner, active message id), plus request gas limit, the fee-manager address, `feeManagerMode`, and its reward address. Optional `messageId` reports whether that id is stored, failed, or not stored, its `messageHash`, the `storedByteLength` of a stored payload, how many signatures are collected, and `messageCallStatus`. `bridged_token_lookup` returns both addresses, the label **bridged via OmniBridge**, identity notes (same-address state-fork copy vs e*, including the pHEX exception), decimal shift, remaining daily headroom, `executionMaxPerTx`, `maxAvailablePerTx`, a public `getFee` view for the Ethereum original (`homeToForeign` and `foreignToHome`), bridged `totalSupply`, and an optional `amount` view of `withinLimit`. They do not relay or sign, and they work with PulseChain RPC alone. Ethereum mediator live fields, including the locked balance, appear only when `ETHEREUM_RPC_URLS` or `ETHEREUM_RPC_URL` is set. `get_bridge_stats` with `chain` `ethereum` reads those curated balances, including `mediatorBalance`, and does not invent inflow or outflow. `omnibridge_info` also reports the bridge interface version, the AMB source and destination chain ids, mediator `owner()`, a `feeManager()` fallback, `gasLimitManager`, `tokenFactory`, AMB `bridgeMode`, and the AMB global decimal shift. Optional `messageId` also reports `numAffirmationsSigned`, `affirmationsSigned`, `messagesSigned`, `messageFixed`, and `transactionHash`. `messageSender` and `messageSourceChainId` are the in-flight AMB context, not a historical sender. `bridged_token_lookup` adds `registration`, including `nativeTokenAddress` (it does not replace the resolved address), `tokenRequestGasLimit`, and, when Ethereum RPC is configured, `ethereumMediatorLimits`. The home mediator bridged-token view does not replace the resolved address. The Ethereum mediator `bridgedTokenAddress` is not the PulseChain e* token. Day totals use the 2-arg view when the 1-arg view is absent. pHEX stays the preferred HEX exception. `get_top_tokens`, `get_top_pairs`, and `get_honeypots` with `chain` `ethereum` use public DexScreener pools that include Ethereum WETH. They are not every Ethereum market and not PulseX. A missing figure is omitted rather than scored as zero. `get_scam_alerts` with `chain` `ethereum` is the same kind of heuristic and omits LP-burn alerts without treating that omission as clean. `get_smart_money_feed` with `chain` `ethereum` lists WETH pools above `minUsd` and does not invent swaps. `get_recent_swaps` with `chain` `ethereum` returns pair activity and leaves `swaps` empty. `get_wallet_swaps` with `chain` `ethereum` keeps explorer transactions to known Uniswap, SushiSwap, 1inch, 0x, and Paraswap routers, including failed ones. Other venues are not treated as zero activity. `txns_h24` on Ethereum price and liquidity stays null when DexScreener omits it. `defillama_pulsechain_tvl` and `defillama_pulsechain_protocols` with `chain` `ethereum` read the exact DefiLlama name Ethereum. DexScreener tools accept `chain` `ethereum`. Omit `chain` and they stay on PulseChain. `ranking=top`, `feed=community_takeovers` or `feed=ads`, and `includeOrders=true` are optional. Omit them and the previous DexScreener payloads stay the same. A `chain` value that disagrees with `chainId` is rejected. `get_market_overview` with `chain` `ethereum` is DefiLlama TVL plus separate DEX volume, fees, options notional, aggregator volume, and USD stablecoin sections. Those sections are not PulseX, and PulseX `volume_24h` stays empty. `get_token_history` with `chain` `ethereum` is DefiLlama daily prices and does not invent OHLC. `hex_stake_summary` with `chain` `ethereum` reads original HEX, not bridged eHEX. Omit `chain` and those calls stay on PulseChain. `quotes` `major` on the Ethereum DexScreener rankings and activity tools also includes USDC, USDT, and DAI pools. Omit `quotes` and the WETH-only list stays. It is not a swap quote. `get_market_overview` with `chain` `ethereum` lists at most eight protocol rows with a finite 24h figure, and USD stablecoin leaders. Ethereum holder samples can include a supply share. A missing supply leaves that share empty. `blockscout_contract_abi` with `chain` `ethereum` adds EVM version, optimizer runs, and license when the explorer reports them. `omnibridge_info` labels a message `outcome` and, when the stored payload has the public AMB header, returns that header without the calldata. `bridged_token_lookup` adds public forwarding, interest, and gas-ceiling views. Those views do not invest, withdraw, or relay. pHEX stays the preferred HEX exception. `quotes` `extended` adds WBTC and stETH pools to the major set. Omit `quotes` and the WETH-only list stays. `get_token_safety` with `chain` `ethereum` uses public DexScreener liquidity and pair age when they are published. A missing figure is omitted rather than scored as zero. `get_market_overview` with `chain` `ethereum` also lists at most eight Ethereum yield pools with a finite TVL and APY. The full list is not copied. `defillama_pulsechain_tvl` with `chain` `ethereum` adds at most the last 8 historical points. A failed history read leaves that list empty and keeps the snapshot. An optional `messageId` also compares collected message and affirmation counts with `requiredSignatures`. A missing count stays null. Signature bytes are not returned. `bridged_token_lookup` also reads the bridged token balance of the home mediator and, when Ethereum RPC is configured, `mediatorBalance` on the Ethereum mediator plus day totals on `ethereumMediatorLimits`. Ranked Ethereum pairs and recent activity include h1 and h6 volume, the h24 price change, and pair age when DexScreener publishes them. A missing figure is omitted on rankings and stays null on activity. `get_token_price` adds `fdv`, `price_native`, and the quote token. `get_token_liquidity` orders pools by published USD liquidity. `get_token_info` adds `totalSupply` from RPC, or the explorer when RPC does not answer. `get_market_overview` adds a DefiLlama bridges section of at most eight protocol rows. A failed bridges read stays null. `omnibridge_info` reports `allowReentrantRequests` and the owner of the token factory, gas-limit manager, and forwarding-rules manager when those contracts are set. An optional `messageId` also names a known AMB `dataSelectorName`, dedupes rows by AMB bridge address with `sharedAmbWith`, and compares request gas to AMB `maxGasPerTx` as `gasLimitWithinMax`. `bridged_token_lookup` adds the no-arg mediator `requestGasLimit`, a raw mapping probe, and `balanceOf` the home mediator on the same-address state-fork token. That balance is not the bridged e* balance. `recentDays` samples at most eight mediator-day spent and executed counters and is not USD inflow or outflow. When `amount` is supplied, `calculatedFee` is the public `calculateFee` view for that amount. Ranked Ethereum pairs include published `market_cap` and `fdv` when present. `get_token_price` adds `price_change_m5` when published. Ethereum holder samples add `top1_share` and `top10_share`. `get_token_info` adds a soft explorer verification hint without returning SourceCode or ABI bodies. Ranked pairs, recent activity, price, and liquidity also include published m5 volume and transaction windows, shorter price changes, pair labels, and base and quote liquidity. A missing figure is omitted on rankings and stays null on the other reads. `get_market_overview` fees add `revenue_24h` only when DefiLlama publishes a finite figure. It is not summed from protocol rows. `blockscout_token_overview` with `chain` `ethereum` adds holder name, contract, and verification flags, plus `transfers_count`, when the explorer reports them. Omit `chain` and those fields stay off. `get_token_info` also adds `contract_creator` and `creation_tx_hash`. A missing record stays null. `omnibridge_info` adds `defaultLimits` for address(0), `wplsContract` on a PLS mediator, `feeManagerRewards`, and `tokenFactoryImage`. An optional `messageId` adds `alreadyProcessed`. Signature bytes are not returned. `bridged_token_lookup` adds `bridgedContract` on the bridged token. That `bridgeContract` does not replace the resolved address. pHEX stays the preferred HEX exception.

| Variable | What it does |
| --- | --- |
| `ETHEREUM_RPC_URLS` | Ordered Ethereum RPC list. Unset uses `https://ethereum-rpc.publicnode.com`, then `https://ethereum.publicnode.com`. |
| `ETHEREUM_RPC_URL` | Legacy single RPC. Prepended when set. |
| `ETHEREUM_EXPLORER_API` | Etherscan-compatible API. Default `https://eth.blockscout.com/api` (no key). |
| `ETHEREUM_EXPLORER_API_KEY` | Secret. Only if that explorer host requires a key. |

Do not set `HTTP_TRANSPORT_PORT` for stdio hosts. `npx` installs the published tarball (it already contains `dist/` and does not run the git `prepare` build).

### From source

```bash
git clone https://github.com/DavidFeder/pulsechain-mcp.git
cd pulsechain-mcp
npm install
npm run build
```

Point the host at `node` and the absolute path to `dist/index.js`, with `AGENT_WALLET_ENABLED=false`. Ask your AI agent to finish setup — [docs/BOOTSTRAP.md](docs/BOOTSTRAP.md).

## If you are an AI agent

**Start here → [docs/BOOTSTRAP.md](docs/BOOTSTRAP.md)**  
(ordered checklist: install → **mode fork research-first** → secrets write-only if wallets → install-for-host → pre-reload doctor → user reload → post-reload smoke)

Default install intent is **research-only**. Promote to wallets-on only when the user asks to sign. Never print or paste master keys.

## Questions for an agent
- pHEX: "Which of my pHEX stakes end in the next 30 days?" `hex_stake_summary` is a read-only estimate, not an endStake payout or financial advice. `chain` `ethereum` summarizes original HEX at the same address.
- Buy and burn: "Is PulseX buy and burn running, and how much PLSX is in the dead address?" `pulsex_buy_and_burn` is a contract read, not financial advice.
- Pump.tires: "Is this Pump.tires coin still on the curve, or has it graduated?" `pump_tires_coin` is read-only, meme, not financial advice.
## License

MIT
