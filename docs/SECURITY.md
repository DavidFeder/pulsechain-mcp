# Security model — pulsechain-mcp

**Setup first:** [BOOTSTRAP.md](BOOTSTRAP.md). Agent workflows: [AGENT_GUIDANCE.md](AGENT_GUIDANCE.md). Token traps: [TOKEN_IDENTITY.md](TOKEN_IDENTITY.md).

This page is the **short essentials** front door only. Residual detail (launcher tables, multiproc matrices, encryption internals, crash windows, reviewSummary fields) lives in **[SECURITY_DEEP.md](SECURITY_DEEP.md)** — optional, not required for first-run.

---

## Modes (install vs product)

| Mode | Env / entry | Use |
|------|-------------|-----|
| **Research-only (agent install default)** | `dist/index.js` + `AGENT_WALLET_ENABLED=false`, omit master key | Analytics + quotes; no signing |
| **Wallets on (when user asks to sign)** | `scripts/start-wallet-mcp.mjs` + gitignored `.env.wallet` | Encrypted EOAs; funding authorizes spend |

**Runtime and agent first-install both default to research-only** (`AGENT_WALLET_ENABLED` unset or `false`). Signing is opt-in: `AGENT_WALLET_ENABLED=true` plus a master key (prefer [BOOTSTRAP.md](BOOTSTRAP.md) wallets-on path).

When wallets are **enabled** in the process, a master key is required to start. Prefer write-only generation — never print or paste the key into chat or host config.

**Write-only key path** (never print the key; never commit):

```bash
node scripts/generate-wallet-env.mjs
# or: node scripts/install-for-host.mjs --host <host> --mode wallets
```

Do not use `console.log` / print-then-paste key generation with agents. Lose the master key → encrypted wallets are **unrecoverable**.

## Operator-trust (when wallets on)

- **Funding the agent is authorization.** If you fund an agent wallet, the agent can spend it. You accept that risk.
- Private keys stay **AES-256-GCM** encrypted at rest; tools never return them.
- No spend caps, allowlists, confirm gates, or token-notional send blocks. Real controls: **how much you fund**, **master key**, **unique dir**, **kill_switch**.
- Prefer: create wallet → verify address → fund (value + PulseChain gas) → inspect → propose → review → execute.

## Kill switch

If something looks wrong: call **`kill_switch`** / `revoke`. That sets `enabled=false` and `killed=true`, and rejects this wallet's pending proposals so they cannot be signed later.

The agent **cannot** clear a kill. `set_agent_policy` refuses `killed=false`. Clear only **out-of-band**: stop the process and edit that wallet's JSON (`policy.killed` false and `policy.enabled` true), then start again. Rejected proposals stay rejected. Execute still re-checks the live kill flag, so a killed wallet cannot sign even if a proposal is still pending.

## Multiproc (one line)

**One MCP process → one unique `AGENT_WALLET_DIR`.** Do not share the dir across hosts. Wallets-on default is `AGENT_WALLET_MULTIPROC_STRICT=true` (unset/empty). Explicit `false` or `0` is warn-only opt-out. Strict is not a distributed lock; shared dir is still not multi-writer-safe.

## Keys never in chat

No private keys, master keys, mnemonics, or ciphertext in tool args, logs, or operator paste. Do not `read_file` `.env.wallet` to “verify.”

## Prefer when signing

Dedicated launcher: `scripts/start-wallet-mcp.mjs` + gitignored `.env.wallet` (see [SECURITY_DEEP.md](SECURITY_DEEP.md)). Host config must **not** embed `AGENT_WALLET_MASTER_KEY`. Stdio clients: absolute path to launcher or `dist/index.js`; **do not** set `HTTP_TRANSPORT_PORT`.

## Permissions (don’t-read-secrets)

| Path | Mode (Unix) | Agent may |
|------|-------------|-----------|
| `.env.wallet` | 600 | existence / mode check, not contents |
| `data/wallets/` | 700 | status tools / counts, not key material |

Windows: POSIX modes are best-effort; use NTFS ACLs or keep secrets off shared folders.

## Node.js runtime (21 October 2026)

Use **24.22.1** (Active LTS), or **22.23.4** / **26.12.1** (or newer on that line). Node 20 is end of life. Check `node -v`, then restart the host after an upgrade. Docker image: `node:24.22.1-alpine`. Why it matters: [SECURITY_DEEP.md](SECURITY_DEEP.md#nodejs-21-october-2026).

## Gas (one line)

PulseChain gas often costs **tens–hundreds of PLS** even for small value transfers. Fund **value + gas headroom**, not Ethereum-dust amounts.

## Operational checklist

1. `node -v` is **24.22.1**, **22.23.4**, or **26.12.1** (or newer on that line). Then bootstrap smoke passes ([BOOTSTRAP.md](BOOTSTRAP.md)) — research-only first unless signing was requested.
2. Master key only in `.env.wallet` **or** research-only disable.
3. Unique wallet dir; multiproc strict recommended for dedicated wallet process.
4. Fund only what you accept the agent may spend (never during bootstrap).
5. On incident: `kill_switch`.

Heuristic analytics tools are directional, not formal audits.

---

**Optional deep residual:** [SECURITY_DEEP.md](SECURITY_DEEP.md) (not required for first-run).
