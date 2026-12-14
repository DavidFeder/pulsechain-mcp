# Advanced operator notes — multi-RPC, env, Docker

Deep detail for operators who need more than the README front door.  
Security / wallets: [SECURITY.md](SECURITY.md) (essentials) · [SECURITY_DEEP.md](SECURITY_DEEP.md) (optional residual). Agent rules: [AGENT_GUIDANCE.md](AGENT_GUIDANCE.md).

---

## Multi-RPC

Ordered failover. Put preferred URL first: local → LAN → official `rpc.pulsechain.com` → canonical PublicNode → legacy PublicNode host → PulseChainStats.

1. Requests try RPCs in list order.  
2. On timeout / connection / HTTP 429·5xx / transport failure → next URL.  
3. Failed endpoints enter a short cooldown (not retried every call).  
4. Inspect with **`get_rpc_health`** (passive default; `probe=true` sparingly).

| Field | Meaning |
|-------|---------|
| `primaryRpcUrl` | First URL in configured list — not auto-picked by latency |
| `activeRpcUrl` | Last success/probe — **not sticky**; does not reorder failover |

**Defaults (mainnet 369)** when unset: `rpc.pulsechain.com` → `pulsechain-rpc.publicnode.com` → `pulsechain.publicnode.com` → `rpc.pulsechainstats.com`.

**Defaults (testnet 943)** when unset: `rpc.v4.testnet.pulsechain.com`.

If an existing `PULSECHAIN_RPC_URLS` value still lists an endpoint that no longer answers, delete that URL. The official execution RPC is `https://rpc.pulsechain.com` on mainnet and `https://rpc.v4.testnet.pulsechain.com` on testnet.

```bash
# Local + public
PULSECHAIN_RPC_URLS=http://127.0.0.1:8545,https://rpc.pulsechain.com,https://pulsechain-rpc.publicnode.com,https://pulsechain.publicnode.com,https://rpc.pulsechainstats.com

# Public only
PULSECHAIN_RPC_URLS=https://rpc.pulsechain.com,https://pulsechain-rpc.publicnode.com,https://pulsechain.publicnode.com,https://rpc.pulsechainstats.com

# Testnet
PULSECHAIN_NETWORK=testnet
```

PulseChainStats **website** stats are not scraped — only its public JSON-RPC is used.

### Ethereum research (optional)

Separate from the PulseChain list. These variables are not required for normal PulseChain use. Unset `ETHEREUM_*` does not change PulseChain RPC, explorer, health, or default tool results. A tool call with `chain=ethereum` is research-only (chain id 1, native ETH). It does not sign, quote, prepare, or use the wallet. `omnibridge_info` and `bridged_token_lookup` also run with PulseChain RPC alone.

| Variable | Default when an Ethereum read runs | Notes |
|----------|-------------------------------------|--------|
| `ETHEREUM_RPC_URLS` | `https://ethereum-rpc.publicnode.com`, then `https://ethereum.publicnode.com` | Ordered failover. Not used for PulseChain. |
| `ETHEREUM_RPC_URL` | prepended when set | Legacy single URL |
| `ETHEREUM_EXPLORER_API` | `https://eth.blockscout.com/api` | Etherscan-compatible. The default Blockscout host works without a key. |
| `ETHEREUM_EXPLORER_API_KEY` | unset | Secret. Send only if your explorer host requires `apikey`. |

`get_rpc_health` and `pulsechain_health` include an `ethereum` section only when an `ETHEREUM_*` variable is set. When none are set, those payloads stay PulseChain-only. `blockscout_event_logs` with `chain=ethereum` is `eth_getLogs` (max 5000 blocks). `get_gas_price` then includes base fee, priority fee, and a short fee history. `estimate_gas` is `eth_estimateGas` and does not send. `read_contract` `calls` batches up to 20 reads through Multicall3. `get_token_info` `crossChain=true` is the same-address comparison and does not need an RPC. `hex_stake_summary`, `get_bridge_stats`, `get_token_history`, `get_market_overview`, `get_top_tokens`, `get_top_pairs`, `get_honeypots`, `defillama_pulsechain_tvl`, `defillama_pulsechain_protocols`, and the DexScreener tools accept `chain=ethereum` and do not sign. Ethereum history is DefiLlama daily prices, not invented OHLC. Ethereum market overview is DefiLlama TVL plus separate DEX volume, fees, options notional, aggregator volume, derivatives volume, and USD stablecoin sections. The stablecoin section adds at most the last 8 chain-total USD points. Overview chart breakdowns and per-asset series are not copied. PulseX volume stays empty. Ethereum rankings and `get_scam_alerts` are DexScreener pools that include Ethereum WETH, not a full-market list. `get_smart_money_feed`, `get_recent_swaps`, and `get_wallet_swaps` accept `chain=ethereum` and do not invent PulseX swaps. `get_recent_swaps` fills `swaps` from a short public v2 and v3 Swap-log window. `get_wallet_swaps` fills pair, tokens, and amounts from receipt Swap logs when they are present. An empty window stays empty. Scam alerts omit LP burns. DexScreener `ranking`, `feed`, and `includeOrders` are optional and default to the previous PulseChain payloads. `omnibridge_info` and `bridged_token_lookup` read the official bridge.pulsechain.com mediators with PulseChain RPC alone, including `feeManagerMode`, `messageHash`, `storedByteLength`, `maxAvailablePerTx`, a public `getFee` view, `registration` (including `nativeTokenAddress`), `tokenRequestGasLimit`, `transactionHash`, and `messageFixed`, and do not relay or sign. The Ethereum mediator `bridgedTokenAddress` is not the PulseChain e* token. Ethereum pair rows can include published m5 windows, labels, base and quote liquidity, and `boosts_active` when the pair publishes it. Omit chain and PulseChain payloads do not add that field. Fees can include `revenue_24h` when DefiLlama publishes it. `omnibridge_info` can include `defaultLimits`, `wplsContract`, `feeManagerRewards`, `tokenFactoryImage`, `alreadyProcessed`, and `failedMessageGasLimit`. Signature bytes are not returned. `bridged_token_lookup` can include `bridgedContract` without replacing the resolved address. pHEX stays the preferred HEX exception.

---

## Environment variables (summary)

Copy [`.env.example`](../.env.example) → `.env`. Dedicated wallet process: [`.env.wallet.example`](../.env.wallet.example).

| Variable | Default | Notes |
|----------|---------|--------|
| `PULSECHAIN_RPC_URLS` | multi public | Ordered list |
| `PULSECHAIN_RPC_URL` | merged | Legacy single; prepended when set |
| `PULSECHAIN_NETWORK` | `mainnet` | or `testnet` |
| `PULSECHAIN_TOOL_PROFILE` | `slim` | `full` also registers 15 deprecated `pulsechain_*` chain aliases |
| `PULSECHAIN_EXPLORER_API` | mainnet: scan.pulsechain.com API; testnet: api.scan.v4.testnet.pulsechain.com/api | BlockScout-compatible |
| `PULSEX_SUBGRAPH_V1` / `V2` | mainnet: graph.pulsechain.com; testnet: graph.v4.testnet.pulsechain.com | PulseX |
| `HTTP_TIMEOUT_MS` | `30000` | Explorer/subgraph/per-RPC |
| `AGENT_WALLET_ENABLED` | **`false`** | Research-only default; set `true` to opt in to signing |
| `AGENT_WALLET_MASTER_KEY` | empty | **Required** when wallets on |
| `AGENT_WALLET_DIR` | `./data/wallets` | One process → one unique dir |
| `AGENT_WALLET_MULTIPROC_STRICT` | wallets-on: `true` if unset/empty; research-only unset: `false` | `false`/`0` warn-only opt-out; `true`/`1` refuse writes on foreign owner. Not a distributed lock |
| `AGENT_WALLET_MRTR_SECRET` | unused leftover | Unused for wallet writes. HTTP + wallets does not require it. If set, ≥32 bytes UTF-8. Do not reuse `AGENT_WALLET_MASTER_KEY` |
| `SWITCH_API_KEY` | empty | Operator-gated Switch only |
| `HTTP_TRANSPORT_PORT` | empty | If set: HTTP-only (breaks stdio hosts) |
| `LOG_LEVEL` | `info` | stderr only |
| `ETHEREUM_RPC_URLS` | public Ethereum list on an Ethereum read | Research-only. Does not replace `PULSECHAIN_RPC_URLS` |
| `ETHEREUM_RPC_URL` | prepended when set | Legacy single Ethereum RPC |
| `ETHEREUM_EXPLORER_API` | `https://eth.blockscout.com/api` | No key required for that default |
| `ETHEREUM_EXPLORER_API_KEY` | empty | Secret. Only when the explorer host requires it |

When `PULSECHAIN_NETWORK=testnet` and explorer/subgraph env vars are unset, the server uses official testnet v4 hosts (`api.scan.v4.testnet.pulsechain.com`, `graph.v4.testnet.pulsechain.com`). `pulsechain_health` and `pulsechain://chain/config` still report `networkMismatch` if you point testnet at the mainnet hosts.

---

## Agent wallet kill switch

`kill_switch` and `revoke` set `policy.enabled=false` and `policy.killed=true` and reject that wallet's pending proposals (not-yet-broadcast). No MCP tool can set `killed=false`, including `set_agent_policy`.

To resume signing: stop the MCP process, edit `<AGENT_WALLET_DIR>/aw_<id>.json`, set `policy.killed` to `false` and `policy.enabled` to `true`, then start the process again. Proposals rejected by the kill stay rejected. Execute still refuses while `killed` is true even if a proposal file is still `pending`. There is no spend cap, allowlist, or confirm gate. Once the wallet is enabled and not killed, funding still authorizes spend.

---

## Client hosts (stdio)

1. Patched Node as `command`. Prefer **24.22.1** (`node -v`). **22.23.4+** and **26.12.1+** are the other supported lines. See [SECURITY.md](SECURITY.md#nodejs-runtime-21-october-2026).  
2. Absolute path to `dist/index.js` (or wallet launcher).  
3. Research-only by default (no master key). Master key required only when `AGENT_WALLET_ENABLED=true`.  
4. **Unset** `HTTP_TRANSPORT_PORT` for Cursor/Grok/Claude/Codex.  
5. Logs on **stderr**; stdout is JSON-RPC.

| OS | Path style |
|----|------------|
| Windows | Prefer `C:/Users/…/PulseChainMCP/dist/index.js` |
| macOS / Linux | `/Users/…` or `/home/…` absolute paths |

Samples: [`examples/`](../examples/).

---

## Docker / one-command setup

Optional local packaging. **Not required** for Cursor/Grok/Claude/Codex (keep host Node stdio).

```bash
cp .env.docker.example .env.docker
# Edit .env.docker — compose env_file is the real config surface
docker compose up --build
```

| Artifact | Role |
|----------|------|
| `Dockerfile` | Multi-stage Node **24.22.1** (Alpine); non-root; no secrets; image ENV wallets **false** (secretless) |
| `docker-compose.yml` | `env_file: .env.docker` (required); wallet volume commented |
| `.env.docker.example` | Template → gitignored `.env.docker` |

**Config surface:** put RPC, wallet flags, and keys in **`.env.docker`**. Compose does not re-map those from host shell interpolation. Missing `.env.docker` fails loudly.

Containers default to **research-only** (`AGENT_WALLET_ENABLED=false`) so the image never needs a baked master key. To enable wallets in Docker: set the key + flag in `.env.docker` and a unique volume. Product default for host Node remains wallets-on.

**Networking:** Docker Desktop uses `host.docker.internal` to reach a host Go-Pulse RPC (see `.env.docker.example`). On Linux, prefer `network_mode: host` in compose for `127.0.0.1:8545`.

### stdio vs HTTP in Docker

| Mode | When |
|------|------|
| **stdio** (default) | Compose smoke; not a substitute for IDE host spawn |
| **HTTP** | Set `HTTP_TRANSPORT_PORT` in `.env.docker` — binds 127.0.0.1 only |

### Wallet volumes

One container → one unique volume/dir. Never share with another writer. Never bake `AGENT_WALLET_MASTER_KEY` into the image.

```bash
docker build -t pulsechain-mcp .
docker run --rm -it -e AGENT_WALLET_ENABLED=false pulsechain-mcp
```

---

## Optional Streamable HTTP (local only)

Set `HTTP_TRANSPORT_PORT` only when **not** using stdio agent hosts. Serves `/mcp` + `GET /health` on `127.0.0.1`. Request bodies over 4 MiB and JSON-RPC batches over 100 messages are refused. A tool call whose arguments contain more than 10,000 array elements and object members combined is refused before schema validation. `AGENT_WALLET_MRTR_SECRET` is unused for wallet writes; HTTP + wallets does not require it. If set, ≥32 bytes UTF-8. Do not reuse `AGENT_WALLET_MASTER_KEY`. Shared `AGENT_WALLET_DIR` is still not multi-writer-safe.
