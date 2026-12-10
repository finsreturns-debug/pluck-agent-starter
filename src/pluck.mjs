#!/usr/bin/env node
/**
 * Pluck agent starter (MIT).
 * No dependencies, Node 18+ (global fetch).
 *
 *   node src/pluck.mjs tools
 *   node src/pluck.mjs hook "Stop buying bitter matcha. This one is ceremonial grade."
 *   node src/pluck.mjs challenge domain-intel domain=plucklive.com
 *   PLUCK_API_KEY=plk1... node src/pluck.mjs pay domain-intel domain=plucklive.com
 *   PLUCK_API_KEY=plk1... node src/pluck.mjs mcp-call score_tiktok_hook '{"hook":"..."}'
 */

const BASE = process.env.PLUCK_BASE_URL || "https://plucklive.com";
const KEY = process.env.PLUCK_API_KEY || "";
const UA = "pluck-agent-starter/1.0 (+https://github.com/finsreturns-debug/pluck-agent-starter)";

const j = (o) => JSON.stringify(o, null, 2);

function query(pairs) {
  const p = new URLSearchParams();
  for (const kv of pairs) {
    const i = kv.indexOf("=");
    if (i < 0) throw new Error(`bad query pair "${kv}", expected key=value`);
    p.set(kv.slice(0, i), kv.slice(i + 1));
  }
  return p.toString();
}

async function readJson(res) {
  const text = await res.text();
  try { return { text, json: JSON.parse(text) }; }
  catch { return { text, json: null }; }
}

/** MCP Streamable HTTP: JSON-RPC over POST, stateless when no MCP-Session-Id is returned. */
async function jsonrpc(method, params) {
  const res = await fetch(`${BASE}/api/mcp`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "user-agent": UA,
      ...(KEY ? { "x-pluck-key": KEY } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: Math.floor(Math.random() * 1e6), method, params }),
  });
  const { text } = await readJson(res);
  // Streamable HTTP servers may answer with an SSE frame: "event: message\ndata: {...}".
  const payload = text.trim().startsWith("{") ? text : (text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).pop() || text);
  return { status: res.status, headers: Object.fromEntries(res.headers), body: JSON.parse(payload) };
}

async function mcpHandshake() {
  const init = await jsonrpc("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "pluck-agent-starter", version: "1.0.0" },
  });
  const list = await jsonrpc("tools/list", {});
  const { serverInfo, protocolVersion } = init.body.result;
  return { serverInfo, protocolVersion, tools: list.body.result.tools };
}

async function cmdTools() {
  const { serverInfo, protocolVersion, tools } = await mcpHandshake();
  return { serverInfo, protocolVersion, toolCount: tools.length, tools: tools.map((t) => ({ name: t.name, description: t.description })) };
}

async function cmdHook(hookText) {
  const res = await fetch(`${BASE}/api/tools/score-hook`, {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": UA },
    body: JSON.stringify({ hook: hookText, product: process.env.PLUCK_PRODUCT || "general ecommerce" }),
  });
  const { json, text } = await readJson(res);
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
  return json;
}

/** Shows the live x402 v2 / Tempo MPP payment challenge without paying anything. */
async function cmdChallenge([endpoint, ...pairs]) {
  const url = `${BASE}/api/x402/${endpoint}${pairs.length ? `?${query(pairs)}` : ""}`;
  const res = await fetch(url, { headers: { "user-agent": UA } });
  if (res.status !== 402) throw new Error(`expected HTTP 402, got ${res.status}`);
  const decoded = {};
  const header = res.headers.get("payment-required");
  if (header) {
    try { decoded["payment-required"] = JSON.parse(Buffer.from(header, "base64").toString("utf8")); }
    catch { decoded["payment-required-raw"] = header; }
  }
  const body = (await readJson(res)).json;
  return {
    httpStatus: res.status,
    wwwAuthenticate: res.headers.get("www-authenticate")?.slice(0, 400) ?? null,
    x402: decoded["payment-required"] ?? null,
    body: body ? { x402Version: body.x402Version, error: body.error, accepts: body.accepts, resource: body.resource } : null,
  };
}

/** Paid call using a Pluck Pro key (x-pluck-key). Requires PLUCK_API_KEY. */
async function cmdPay([endpoint, ...pairs]) {
  if (!KEY) throw new Error("set PLUCK_API_KEY (x-pluck-key from https://plucklive.com/pricing)");
  const url = `${BASE}/api/x402/${endpoint}${pairs.length ? `?${query(pairs)}` : ""}`;
  const res = await fetch(url, { headers: { "user-agent": UA, "x-pluck-key": KEY } });
  const { json, text } = await readJson(res);
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 300)}`);
  return json;
}

async function cmdMcpCall([name, argsJson = "{}"]) {
  await mcpHandshake();
  const res = await jsonrpc("tools/call", { name, arguments: JSON.parse(argsJson) });
  if (res.status === 402 || res.body?.error) {
    const e = res.body?.error;
    return { status: res.status, note: "tool call needs a payment rail or x-pluck-key", error: e, wwwAuthenticate: res.headers["www-authenticate"]?.slice(0, 400) ?? null };
  }
  return res.body.result;
}

const main = async () => {
  const [cmd, ...args] = process.argv.slice(2);
  const run = { tools: cmdTools, hook: () => cmdHook(args.join(" ")), challenge: () => cmdChallenge(args), pay: () => cmdPay(args), "mcp-call": () => cmdMcpCall(args) }[cmd];
  if (!run) {
    console.error("usage: node src/pluck.mjs <tools|hook|challenge|pay|mcp-call> [args]");
    process.exit(2);
  }
  console.log(j(await run()));
};

main().catch((e) => { console.error("error:", e.message); process.exit(1); });
