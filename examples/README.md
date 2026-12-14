# Client MCP config examples

Copy-paste templates for hosting **pulsechain-mcp** over **stdio**.  
Server version matches **`package.json`** (see `npm pkg get version`).

Install from GitHub, then build. The samples below point the host at `node` and the absolute path to `dist/index.js`. See the root README. Research-only (`AGENT_WALLET_ENABLED=false`).

## Agents: setup path

**Follow [docs/BOOTSTRAP.md](../docs/BOOTSTRAP.md)** end-to-end.

Prefer the agent-safe installer (absolute paths, mode fork, no secrets printed):

```bash
node scripts/install-for-host.mjs --host grok --mode research
node scripts/install-for-host.mjs --host grok --mode wallets
```

Do not invent a second install story. After smoke passes: [docs/AGENT_GUIDANCE.md](../docs/AGENT_GUIDANCE.md), [docs/SECURITY.md](../docs/SECURITY.md).

| Mode | Entry | Secrets |
|------|-------|---------|
| **Research-only (agent default)** | `dist/index.js`, `AGENT_WALLET_ENABLED=false` | nowhere — **shipped samples below** |
| **Wallets-on (when user asks to sign)** | [`scripts/start-wallet-mcp.mjs`](../scripts/start-wallet-mcp.mjs) | gitignored [`.env.wallet`](../.env.wallet.example) only — **never** in host config |
| Write-only key ceremony | `node scripts/generate-wallet-env.mjs` | key written to file; **not** printed |

Docker (optional): [docs/OPERATOR.md — Docker](../docs/OPERATOR.md#docker--one-command-setup).

| File | Host |
|------|------|
| [`cursor_mcp_config.json`](cursor_mcp_config.json) | Cursor (project `.cursor/mcp.json` or Cursor MCP settings) |
| [`grok_mcp_config.toml`](grok_mcp_config.toml) | Grok Build / Grok CLI (`~/.grok/config.toml` or project `.grok/config.toml`) |
| [`claude_desktop_config.json`](claude_desktop_config.json) | Claude Desktop (`claude_desktop_config.json`) |
| [`codex_mcp_config.toml`](codex_mcp_config.toml) | OpenAI Codex CLI / IDE / ChatGPT desktop (`~/.codex/config.toml` or project `.codex/config.toml`) |

## Before wiring any client

```bash
npm install          # may already build via prepare
npm run build        # requires dist/index.js; fine to re-run after pull
```

Node **24.22.1+** (or **22.23.4+** / **26.12.1+**) must be on `PATH` (or set `command` to an absolute `node` path). Node 20 is end of life and is not a supported engine.

## Replace placeholders

`REPLACE_WITH_ABSOLUTE_PATH` means your **clone root only** (the directory that contains `package.json` and `dist/` after build). Do **not** append the repo folder name again.

Recommended clone roots: `~/repos/pulsechain-mcp` or `~/mcp/pulsechain-mcp` (operator choice). Avoid cloning inside an unrelated app repo unless the user wants project-scoped MCP.

**Example:** if the clone is `C:/Users/YOU/repos/pulsechain-mcp`, args become `C:/Users/YOU/repos/pulsechain-mcp/dist/index.js`.

### Path notes by OS

| OS | Example absolute path style |
|----|-----------------------------|
| **Windows** | Prefer forward slashes: `C:/Users/YOU/repos/pulsechain-mcp/dist/index.js` |
| **macOS** | `/Users/YOU/repos/pulsechain-mcp/dist/index.js` |
| **Linux** | `/home/YOU/mcp/pulsechain-mcp/dist/index.js` |

## Security defaults (shipped samples)

| Setting | Value | Why |
|---------|--------|-----|
| `AGENT_WALLET_ENABLED` | `"false"` | Agent install default = research-only |
| `AGENT_WALLET_MASTER_KEY` | **omitted** | Never embed in host config |
| `HTTP_TRANSPORT_PORT` | **omitted** | Must stay unset for stdio clients |
| `MAX_PLS_*` | **omitted** | Not product spend-cap safety; operator-trust = fund only what you accept |
| `ETHEREUM_*` | public defaults in the samples | Research-only. Omit them and health stays PulseChain-only |

### Optional Ethereum env

The four host samples already include these lines. They are research-only. Omit them and health stays PulseChain-only. Do not add `ETHEREUM_EXPLORER_API_KEY`; the default Blockscout host does not need it.

```json
"ETHEREUM_RPC_URLS": "https://ethereum-rpc.publicnode.com,https://ethereum.publicnode.com",
"ETHEREUM_EXPLORER_API": "https://eth.blockscout.com/api"
```

### Ethereum research prompt

Ethereum and OmniBridge calls do not sign, quote, prepare, or relay. Copy into the agent after the server is connected:

```text
get_balance for 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045 with chain=ethereum
get_token_info for 0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39 with crossChain=true
blockscout_event_logs with chain=ethereum, address 0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2, and a tight fromBlock/toBlock
get_gas_price with chain=ethereum
omnibridge_info
bridged_token_lookup for 0x02DcdD04e3F455D838cd1249292C58f3B79e3C3C
get_top_pairs with chain=ethereum
```

`crossChain=true` needs no RPC. It names the PulseChain state-fork copy, the bridged e* asset, and the pHEX exception. `omnibridge_info` and `bridged_token_lookup` are research-only. They read the PulseChain home mediator without `ETHEREUM_*` and label the pair **bridged via OmniBridge**. An optional message id adds `messageHash` and `storedByteLength`. The token lookup adds `maxAvailablePerTx` and a public `getFee` view. They do not relay or sign. `get_top_pairs` with `chain=ethereum` lists public DexScreener pools that include Ethereum WETH. Omit `chain` and the PulseX ranking is unchanged.

### Wallets-on host shape (recommended)

Point `args` at the launcher; keep secrets in `.env.wallet` only:

```toml
args = ["REPLACE_WITH_ABSOLUTE_PATH/scripts/start-wallet-mcp.mjs"]
# env: AGENT_WALLET_ENABLED may be true, but NO AGENT_WALLET_MASTER_KEY here
```

Create the env file with write-only ceremony:

```bash
node scripts/generate-wallet-env.mjs
```

### Discouraged alternate

Inline `AGENT_WALLET_MASTER_KEY` in host env (or `mcp add -e AGENT_WALLET_MASTER_KEY=…`) can leak into configs and transcripts. Prefer launcher + `.env.wallet`. If you must use host env expansion, never paste the real key into chat or agent tools.

## Do not use for Cursor / Grok / Claude / Codex stdio

- Setting `HTTP_TRANSPORT_PORT` — process becomes **HTTP-only** and skips stdio  
- Pointing at `src/index.ts` without a runner — use built `dist/index.js` or the wallet launcher  
- Sharing one `AGENT_WALLET_DIR` across multiple MCP host processes  
- Printing or `read_file`-ing the master key to “verify”  

## OpenAI Codex notes

- Config key is **`[mcp_servers.pulsechain-mcp]`** (same shape as Grok TOML samples).
- Default path: `~/.codex/config.toml` (Windows: `%USERPROFILE%\.codex\config.toml`); project `.codex/config.toml` only for trusted projects.
- Optional CLI: `codex mcp add … -- node <path>/dist/index.js` — the full TOML sample is easier when many env vars are required. Do not pass the master key on the CLI.
- Raise `startup_timeout_sec` / `tool_timeout_sec` if cold start or RPC tools time out (sample uses 45 / 120).
- UI: ChatGPT desktop / Codex IDE → Settings → MCP servers → Add server (STDIO).

## Smoke check after connect

Split: **pre-reload** (host doctor/logs only) vs **post-reload** (tools). Full detail: [BOOTSTRAP.md](../docs/BOOTSTRAP.md).

**Pre-reload (install session):** `grok mcp doctor pulsechain-mcp` or host restart/logs — doctor ≠ tools in the current chat.

**Post-reload (new session/turn):**

1. `pulsechain_health` — `version` matches package; `agentWalletEnabled` matches mode  
2. `agent_wallet_status` — master key **configured flag** only (never a secret)  
3. `get_rpc_health` (optional `probe: true`)  
4. Optional: `get_token_balance` or `dexscreener_search`  

If the server never appears: confirm `npm run build`, absolute paths, a patched Node (**24.22.1**, **22.23.4**, or **26.12.1**, or newer on that line), research-only or launcher+`.env.wallet`, and that host logs show no fatal JSON on stderr (`CONFIG_ERROR`, missing `dist/index.js`, etc.). Restart the host after a Node upgrade.

After rebuilding, **restart / reload** the MCP host so it launches the fresh entry.
