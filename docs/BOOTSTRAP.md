# Agent bootstrap — pulsechain-mcp

**Start here.** Follow this list top to bottom. Published installs use `npx -y pulsechain-mcp`. Source checkouts clone and build. Do not invent a third path.

---

## Do NOT (agent anti-patterns)

| Never | Why |
|-------|-----|
| `console.log` / print the master key | Lands in terminal, chat, and tool transcripts |
| Paste the master key into chat | Same leak surface |
| `read_file` / `cat` host config or `.env.wallet` to “verify” the key | Pulls secrets into agent context |
| Write a custom MCP stdio client for smoke | Hosts already expose doctor + tools after reload |
| Fund the agent wallet during bootstrap | Bootstrap is install + smoke only; funding is a later operator step |
| Embed `AGENT_WALLET_MASTER_KEY` in host config samples | Prefer gitignored `.env.wallet` + launcher |

**Verify secrets without reading them:** file existence, optional Unix mode bits, then post-reload `agent_wallet_status` / `masterKeyConfigured`-style flags only.

---

## 1. Install

Node.js **24.22.1** (Active LTS) or newer on a supported line. **22.23.4** and **26.12.1** are the other 21 October 2026 security releases and are fine. Node.js 20 is end of life — do not install it. Check with `node -v` before `npm install`. Details: [SECURITY.md](SECURITY.md#nodejs-runtime-21-october-2026).

### npx (published package)

Research-only. No clone and no master key. Do not set `HTTP_TRANSPORT_PORT`.

Optional env (defaults are fine for mainnet): `PULSECHAIN_RPC_URLS`, `PULSECHAIN_RPC_URL`, `PULSECHAIN_NETWORK`, `PULSECHAIN_EXPLORER_API` (BlockScout API; mainnet default `https://api.scan.pulsechain.com/api`; when `PULSECHAIN_NETWORK=testnet` and this is unset, the server uses the v4 testnet explorer). Ethereum research is optional and off unless a tool call sets `chain` to `ethereum`: `ETHEREUM_RPC_URLS`, `ETHEREUM_RPC_URL`, `ETHEREUM_EXPLORER_API` (default `https://eth.blockscout.com/api`, no key), and secret `ETHEREUM_EXPLORER_API_KEY` only when that explorer host requires one. Example: get_balance for 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045 with chain=ethereum. get_token_info with crossChain=true compares the PulseChain state-fork copy, the bridged e* asset, and the pHEX exception without an RPC. Logs, gas, estimate_gas, get_transaction, get_token_history, get_market_overview, get_top_tokens, get_top_pairs, get_honeypots, defillama_pulsechain_tvl, defillama_pulsechain_protocols, and the DexScreener tools accept the same chain parameter and do not sign. Ethereum history is DefiLlama daily prices. Ethereum market overview is DefiLlama TVL plus separate DEX volume, fees, options notional, aggregator volume, and USD stablecoin sections. PulseX volume stays empty. Ethereum rankings and `get_scam_alerts` use DexScreener pools that include Ethereum WETH. `get_smart_money_feed`, `get_recent_swaps`, and `get_wallet_swaps` also accept `chain=ethereum` and do not invent PulseX swaps. These reads do not invent PulseX candles, volume, or a full-market token list. DexScreener `ranking=top`, `feed=community_takeovers`, `feed=ads`, and `includeOrders=true` are optional. Omit them and the PulseChain DexScreener payloads stay the same. Health includes Ethereum only when an ETHEREUM_* variable is set. Those reads do not change PulseChain defaults. Leave `ETHEREUM_*` unset for normal PulseChain use. `omnibridge_info` and `bridged_token_lookup` are research-only, do not sign or relay, and do not need those variables. They can also report public default limits, wrapped PLS, fee-manager reward addresses, the token-factory image, message `alreadyProcessed`, and bridged-token `bridgedContract`. That contract view does not replace the resolved address. pHEX stays the preferred HEX exception. `hex_stake_summary` and `get_bridge_stats` also accept `chain=ethereum` and do not sign. Do not put `AGENT_WALLET_MASTER_KEY` in this config. Wallets-on still uses the source launcher in section 3.

`npx` runs the published package. That tarball already contains `dist/`. The git `prepare` script (which builds on `npm install` from a clone) does not run for an npm install.

**Claude Desktop** — macOS `~/Library/Application Support/Claude/claude_desktop_config.json`, Windows `%APPDATA%\Claude\claude_desktop_config.json`:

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

**Cursor** — project `.cursor/mcp.json` or Cursor MCP settings. Same `mcpServers` block as Claude Desktop.

**Generic MCP client:**

```json
{
  "command": "npx",
  "args": ["-y", "pulsechain-mcp"],
  "env": {
    "AGENT_WALLET_ENABLED": "false"
  }
}
```

Skip section 4 when the host already launches `npx -y pulsechain-mcp`. The installer below is for a source checkout.

### Clone and build

**Recommended clone locations** (operator choice):

- `~/repos/pulsechain-mcp`
- `~/mcp/pulsechain-mcp`
- Or any dedicated folder you control

**Avoid** cloning inside an unrelated app repo unless the user wants a project-scoped MCP only for that app.

```bash
git clone https://github.com/DavidFeder/pulsechain-mcp.git
cd pulsechain-mcp
npm install          # may already run build via prepare
npm run build        # fine to re-run after pull
```

Confirm `dist/index.js` exists. That file is the research-only host entry.

**Path fill:** in examples, `REPLACE_WITH_ABSOLUTE_PATH` means the **clone root only** (folder with `package.json` and `dist/`). Prefer forward slashes on Windows (`C:/Users/YOU/repos/pulsechain-mcp`).

---

## 2. Pick mode first (agent default = research-only)

| Intent | When | Entry | Secrets |
|--------|------|-------|---------|
| **Research-only (agent default)** | User said “set it up / install” with no signing ask | `dist/index.js`, `AGENT_WALLET_ENABLED=false` | nowhere |
| **Wallets-on** | User explicitly wants signing / agent wallets | `scripts/start-wallet-mcp.mjs` | gitignored `.env.wallet` only |

If the user only asked to install, choose **research-only first**. Promoting to wallets-on is an **explicit later step**.

**Runtime default matches agent first-install:** `AGENT_WALLET_ENABLED` unset or `false` is research-only. Signing requires an explicit `AGENT_WALLET_ENABLED=true` plus a master key.

---

## 3. Secrets ceremony (wallets-on only)

Skip this entire section for research-only.

**Recommended (write-only):**

```bash
node scripts/generate-wallet-env.mjs
# or via installer:
node scripts/install-for-host.mjs --host grok --mode wallets
```

Behavior:

1. Creates `.env.wallet` from `.env.wallet.example` if missing  
2. **Refuses** if `.env.wallet` already exists (no overwrite)  
3. Writes the master key **into the file only**  
4. Prints success **without** printing the key  
5. Sets file mode **600** / wallet dir **700** where the OS supports it  

| Path | Mode (Unix) | Agent may |
|------|-------------|-----------|
| `.env.wallet` | 600 | existence check, **not** contents |
| `data/wallets/` | 700 | list counts / status tools, **not** key material |
| Host config (if it ever had an inline key — discouraged) | 600 | avoid reading after write |

**Windows:** POSIX `chmod` is best-effort only; NTFS ACLs are operator-managed. Do not fail install solely because mode bits are incomplete.

Lose the master key → encrypted wallets cannot be recovered.

**Discouraged alternate:** putting `AGENT_WALLET_MASTER_KEY` in host env (including `grok mcp add -e AGENT_WALLET_MASTER_KEY=…`). That still lands in config files and often in transcripts. Prefer launcher + `.env.wallet`.

**Migration (pre–launcher / pre-1.0.2 host configs):** if the host still embeds `AGENT_WALLET_MASTER_KEY`, move to write-only `.env.wallet` + `scripts/start-wallet-mcp.mjs`, then **remove** the inline key from host config (do not leave both).

---

## 4. Wire host (prefer install script)

```bash
# Research-only (default)
node scripts/install-for-host.mjs --host grok --mode research

# Wallets-on (after user asks to sign)
node scripts/install-for-host.mjs --host grok --mode wallets
```

Supported `--host`: `grok` | `cursor` | `claude` | `codex`.

The script:

- Resolves **absolute** paths from the clone root  
- Research: host sample → `dist/index.js`, wallets off, **no** secrets  
- Wallets: ensures `.env.wallet` via write-only path (or leaves existing file), host sample → `scripts/start-wallet-mcp.mjs`, **never** embeds master key  
- Writes a sample under `data/install-host-configs/` (gitignored if under `data/`; safe to re-run)  
- Prints **next steps only** (merge sample, reload, doctor, smoke tool names)  
- Never prints secrets; never requires opening secret files  

**Idempotent:** re-run is safe. Existing `.env.wallet` is not overwritten. Host sample files may be regenerated (no secrets in them).

### Manual samples (if you skip the script)

| Host | Sample | Config location |
|------|--------|-----------------|
| Cursor | [`examples/cursor_mcp_config.json`](../examples/cursor_mcp_config.json) | `.cursor/mcp.json` or Cursor MCP settings |
| Claude Desktop | [`examples/claude_desktop_config.json`](../examples/claude_desktop_config.json) | Claude desktop MCP config |
| Grok Build | [`examples/grok_mcp_config.toml`](../examples/grok_mcp_config.toml) | `~/.grok/config.toml` or project `.grok/config.toml` |
| OpenAI Codex | [`examples/codex_mcp_config.toml`](../examples/codex_mcp_config.toml) | `~/.codex/config.toml` or project `.codex/config.toml` |

Shipped examples are **research-only** (agent default). Wallets-on host config points at the launcher; details in [examples/README.md](../examples/README.md).

**Do not set `HTTP_TRANSPORT_PORT`** — stdio hosts need stdout for the protocol.

Optional: `grok mcp add …` works for research-only env flags, but **avoid** `-e AGENT_WALLET_MASTER_KEY=…` (transcript/config leak). Prefer `install-for-host` + launcher.

---

## 5. Pre-reload doctor (this install session)

This install session **cannot** call PulseChain MCP tools until the host reloads MCP. Doctor ≠ tools injected into the current chat.

| Host | Pre-reload check |
|------|------------------|
| Grok | `grok mcp doctor pulsechain-mcp` — command found, handshake OK, tool count |
| Cursor / Claude | Restart MCP / app; check host logs for clean start |
| Codex | `codex mcp list` / restart extension; check host logs |

Do **not** invent a custom stdio MCP client to “smoke” from this session.

---

## 6. User reloads host

After editing config or running `npm run build`, **restart or reload MCP** so the host launches the fresh entry (`dist/index.js` or the wallet launcher).

| Host | Typical action |
|------|----------------|
| Cursor | Reload MCP / restart window |
| Claude Desktop | Restart app |
| Grok | Restart or re-check with doctor after reload |
| Codex | Restart extension / app |

---

## 7. Post-reload smoke (new session / turn)

Call **after** reload, in order:

1. **`pulsechain_health`** — `version` matches `package.json` / `npm pkg get version` (do **not** hardcode an old pin as the only instruction); `agentWalletEnabled` matches the mode you chose  
2. **`agent_wallet_status`** — flags only (`masterKeyConfigured`, enabled, dir); **no** private key, master key, or ciphertext  
3. Optional: `get_rpc_health`, `get_token_balance`, or `dexscreener_search`  

When wallets are on: **funding authorizes** (operator-trust) — if you later fund a wallet, the agent can spend it. Use `kill_switch` in emergencies. Do **not** fund during bootstrap smoke.

If the server never appears: rebuild, fix absolute paths, put a patched Node (**24.22.1**, **22.23.4**, or **26.12.1**, or newer on that line) on PATH, research-only or launcher+`.env.wallet`, and check host stderr for `CONFIG_ERROR`. Restart the host after upgrading Node so it spawns the new binary.

---

## 8. Where next (after smoke passes)

| Need | Doc |
|------|-----|
| Day-to-day agent rules, research & swap flows | [AGENT_GUIDANCE.md](AGENT_GUIDANCE.md) |
| Address-first identity, e*/p*, HEX/DAI traps | [TOKEN_IDENTITY.md](TOKEN_IDENTITY.md) |
| Piteas / Switch quote → prepare | [AGGREGATORS.md](AGGREGATORS.md) |
| Security essentials (short) | [SECURITY.md](SECURITY.md) |
| Security residual detail (optional) | [SECURITY_DEEP.md](SECURITY_DEEP.md) |
| Multi-RPC, env table, Docker | [OPERATOR.md](OPERATOR.md) |
| Client sample notes | [examples/README.md](../examples/README.md) |

**Promote to wallets-on later:** re-run `install-for-host.mjs --mode wallets`, merge the new host sample, reload, smoke again — still no fund until the operator is ready.

**Not onboarding:** [CHANGELOG.md](../CHANGELOG.md), [MIGRATION_NOTES.md](../MIGRATION_NOTES.md).
