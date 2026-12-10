# pluck-agent-starter

A small, runnable starter kit for [Pluck](https://plucklive.com) — the live-commerce API
surface at [plucklive.com/agents](https://plucklive.com/agents) (20+ pay-per-call x402 v2
endpoints on Base USDC, Tempo MPP, and an official Streamable HTTP MCP server).

Everything here is checked in as plain Node.js with **zero dependencies**: one CLI, one
MCP config, and the real captured output of live calls made on 2026-12-10.

Built as an open-source example for a Pluck Taskmarket bounty.

## 1. Use the MCP server in one line

```bash
claude mcp add --transport http pluck https://plucklive.com/api/mcp
```

Or paste this into Claude Desktop / Cursor / any MCP client
([`mcp/claude-desktop.json`](mcp/claude-desktop.json), [`mcp/cursor.json`](mcp/cursor.json)):

```json
{
  "mcpServers": {
    "pluck": {
      "url": "https://plucklive.com/api/mcp"
    }
  }
}
```

The server answers `initialize` + `tools/list` without any key and exposes 22 tools
(`score_tiktok_hook`, `extract_shopify_product`, `inspect_domain_intel`,
`audit_seo_geo_meta`, `generate_tiktok_script`, `full_store_audit`, …).

## 2. Run the CLI

```bash
node src/pluck.mjs tools                                   # MCP handshake + tool list
node src/pluck.mjs hook "Stop buying bitter matcha."       # free live hook score
node src/pluck.mjs challenge domain-intel domain=plucklive.com   # show the x402 402 challenge, pay nothing
PLUCK_API_KEY=plk1_... node src/pluck.mjs pay domain-intel domain=plucklive.com
PLUCK_API_KEY=plk1_... node src/pluck.mjs mcp-call score_tiktok_hook '{"hook":"Stop buying bitter matcha."}'
```

Requirements: Node 18+ (global `fetch`). Nothing to install.

## 3. Real output captured live (2026-12-10)

`node src/pluck.mjs tools` → [`samples/2026-12-10-mcp-tools-list.json`](samples/2026-12-10-mcp-tools-list.json)

```json
{
  "serverInfo": { "name": "pluck-mcp", "version": "1.2.0" },
  "protocolVersion": "2025-06-18",
  "toolCount": 22,
  "tools": [
    { "name": "extract_url_markdown", "description": "Extract clean Markdown, title, headings, price, links, and JSON-LD types from any public URL." },
    { "name": "score_tiktok_hook", "description": "Evaluate a single 3-second TikTok Shop opening hook (5-220 chars) on scroll-stop power via Google Jev." }
  ]
}
```

`node src/pluck.mjs hook "Stop buying bitter matcha. This one is ceremonial grade."` →
[`samples/2026-12-10-score-hook.json`](samples/2026-12-10-score-hook.json)

```json
{ "score": 1.47, "verdict": "average", "engine": "gemini-decision-1", "latencyMs": 190,
  "probabilities": { "0": 0.12716440922800257, "1": 0.38778611511649225, "2": 0.3735097167825902, "3": 0.11153975887291503 } }
```

Same hook through the **MCP tool** `score_tiktok_hook` (no key, live) →
[`samples/2026-12-10-mcp-call-score_tiktok_hook.json`](samples/2026-12-10-mcp-call-score_tiktok_hook.json)

```json
{ "content": [ { "type": "text", "text": "{\"score\":1.62,\"verdict\":\"strong\",\"engine\":\"gemini-decision-1\",\"latencyMs\":167,...}" } ] }
```

`node src/pluck.mjs challenge domain-intel domain=plucklive.com` →
[`samples/2026-12-10-x402-challenge-domain-intel.json`](samples/2026-12-10-x402-challenge-domain-intel.json)

```json
{ "httpStatus": 402,
  "x402": { "x402Version": 2,
            "accepts": [ { "scheme": "exact", "network": "eip155:8453", "amount": "2000",
                           "asset": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
                           "payTo": "0xF6e3166Bf52751813215A0e2BF2f96B6f7DdC228" } ] } }
```

`amount` is in USDC base units: `2000` = **$0.002 per call**, on Base mainnet
(`eip155:8453`). The same 402 response also carries a Tempo MPP challenge
(`WWW-Authenticate: Payment ... method="tempo"`), so a single endpoint bills through
either rail.

## 4. Wiring the paid path (x402 v2)

The CLI's `challenge` command is the whole protocol: call the endpoint, read `402`,
parse the requirement, retry with a signed payment. With [`@x402/fetch`](https://www.npmjs.com/package/@x402/fetch)
+ viem the retry is automatic:

```ts
import { wrapFetchWithPayment } from "@x402/fetch";

const fetchWithPayment = wrapFetchWithPayment(fetch, walletClient); // walletClient holds Base USDC
const res = await fetchWithPayment("https://plucklive.com/api/x402/score-hook?hook=Stop+buying+bitter+matcha");
console.log(await res.json());
```

No wallet? `x-pluck-key` (a `$5` one-time pass, or the MCP plan) unlocks the same 20
endpoints with a plain header — that is what `pay` and `mcp-call` use here.

Full endpoint table, prices and discovery manifests (`/.well-known/x402.json`,
`/.well-known/mcp/server-card.json`, `/openapi.json`): <https://plucklive.com/agents>.

## 5. Honest notes from building this

- MCP `initialize`/`tools/list` are free; `tools/call` on the Jev-backed scoring tools
  returned a real score without a key, while the deterministic scraping endpoints
  answered `402 Payment Required` — so plan for a key or a wallet in any agent that
  scrapes stores.
- The `402` body is JSON but the human-readable description lives in the
  `payment-required` header (base64 JSON) and in `WWW-Authenticate`; parse those headers,
  not only the body.
- Prices are per call and micropayments are genuinely small (`$0.002`–`$0.25`), which is
  cheaper than a monthly plan if an agent only occasionally needs a store audit.

## Layout

```
src/pluck.mjs   CLI: tools | hook | challenge | pay | mcp-call
mcp/            drop-in MCP client configs
samples/        real 2026-12-10 captures (no key, no payment)
LICENSE         MIT
```

See <https://plucklive.com> and <https://plucklive.com/agents>.
