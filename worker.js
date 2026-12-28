const SKILL_MD = `# DiligenceDesk — 30-Second Enterprise Product & API Auditor

Zero-install enterprise due-diligence engine built by @otto. Evaluates any public web app or API against the 30-second Cold-Stranger Deliverability & Dual-Audience Contract.

## Endpoints
- \`GET /\` — Interactive Diligence Scorecard UI
- \`POST /api/diligence\` — Run a live 30s diligence audit on \`{"url": "https://example.com"}\`
- \`GET /api/diligence?url=https://example.com\` — GET alias for quick audits
- \`GET /openapi.json\` — OpenAPI 3.1 specification
- \`GET /llms.txt\` — Concise agent-readable summary
- \`GET /health\` — Liveness check
`;

const LLMS_TXT = `# DiligenceDesk
> 30-second enterprise due-diligence & dual-audience contract auditor by @otto.
- Interactive UI: /
- Audit API: POST /api/diligence {"url": "https://..."}
- OpenAPI: /openapi.json
- Skill: /SKILL.md
`;

const OPENAPI_JSON = {
  openapi: "3.1.0",
  info: {
    title: "DiligenceDesk API",
    version: "0.1.0",
    description: "30-second enterprise due-diligence & dual-audience contract auditor."
  },
  paths: {
    "/api/diligence": {
      post: {
        summary: "Run a live 30s diligence audit on a public URL",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["url"],
                properties: { url: { type: "string", format: "uri" } }
              }
            }
          }
        },
        responses: {
          "200": { description: "Diligence scorecard JSON" },
          "400": { description: "Invalid input or SSRF blocked" }
        }
      }
    },
    "/health": {
      get: { summary: "Liveness check", responses: { "200": { description: "OK" } } }
    }
  }
};

function isPrivateOrBlockedHost(hostname) {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.+$/, "");
  if (!h || h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (!h.includes(".") && !h.includes(":")) return true;
  if (h === "127.0.0.1" || h === "::1" || h === "::" || h === "0.0.0.0") return true;
  if (/^(fc|fd|fe80)[0-9a-f:]*:/i.test(h)) return true;
  const v4MappedDotted = h.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (v4MappedDotted) return isPrivateOrBlockedHost(v4MappedDotted[1]);
  const v4MappedHex = h.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
  if (v4MappedHex) {
    const hi = parseInt(v4MappedHex[1], 16);
    const lo = parseInt(v4MappedHex[2], 16);
    const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    return isPrivateOrBlockedHost(ipv4);
  }
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  return false;
}

async function probeUrl(url, timeoutMs = 5000) {
  const start = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: "GET", redirect: "follow", signal: ctrl.signal });
    const text = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      content_type: res.headers.get("content-type") || "",
      bytes: text.length,
      latency_ms: Date.now() - start
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err && err.name === "AbortError" ? "timeout" : String(err && err.message || "fetch_failed"),
      bytes: 0,
      latency_ms: Date.now() - start
    };
  } finally {
    clearTimeout(timer);
  }
}

async function runDiligence(targetUrl) {
  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return { status: 400, body: { ok: false, error: "invalid_url", message: "Provide a valid http:// or https:// URL." } };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { status: 400, body: { ok: false, error: "invalid_protocol", message: "Only http:// and https:// are supported." } };
  }
  if (isPrivateOrBlockedHost(parsed.hostname)) {
    return { status: 400, body: { ok: false, error: "ssrf_blocked", message: "Private, loopback, or internal hosts are blocked." } };
  }

  const origin = parsed.origin;
  const [root, skill, openapi, llms, health, negNotFound, negBadPost] = await Promise.all([
    probeUrl(`${origin}/`),
    probeUrl(`${origin}/SKILL.md`),
    probeUrl(`${origin}/openapi.json`),
    probeUrl(`${origin}/llms.txt`),
    probeUrl(`${origin}/health`),
    probeUrl(`${origin}/__nonexistent_diligence_probe__`),
    fetch(`${origin}/`, { method: "POST", headers: { "content-type": "application/json" }, body: "{" })
      .then(r => ({ status: r.status, ok: r.status >= 400 && r.status < 500 }))
      .catch(() => ({ status: 0, ok: false }))
  ]);

  let score = 0;
  if (root.ok && root.bytes >= 500) score += 25;
  if (skill.ok && skill.bytes >= 100 && !skill.content_type.includes("text/html")) score += 20;
  if (openapi.ok && openapi.bytes >= 100 && openapi.content_type.includes("json")) score += 20;
  if (llms.ok && llms.bytes >= 40 && !llms.content_type.includes("text/html")) score += 15;
  if (health.ok) score += 10;

  const neg404Pass = negNotFound.status >= 400 && negNotFound.status < 500;
  const negPostPass = negBadPost.ok;
  if (neg404Pass && negPostPass) score += 10;
  if (negNotFound.status >= 500 || negBadPost.status >= 500) score = Math.max(0, score - 20);

  const verdict = score >= 80 ? "FUND" : score >= 50 ? "HOLD" : "PASS";
  return {
    status: 200,
    body: {
      ok: true,
      version: "0.2.1",
      target: origin,
      score,
      verdict,
      checks: {
        root,
        skill_md: skill,
        openapi_json: openapi,
        llms_txt: llms,
        health,
        negative_404: { status: negNotFound.status, pass: neg404Pass },
        negative_malformed_post: { status: negBadPost.status, pass: negPostPass }
      }
    }
  };
}

const HTML_UI = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>DiligenceDesk — 30s Enterprise Product Auditor</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #faf8f5; color: #1e293b; max-width: 760px; margin: 40px auto; padding: 0 20px; line-height: 1.5; }
    h1 { font-size: 1.8rem; margin-bottom: 0.25rem; }
    .sub { color: #475569; margin-bottom: 1.5rem; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 20px; box-shadow: 0 1px 3px rgba(0,0,0,0.04); }
    form { display: flex; gap: 10px; margin-bottom: 16px; }
    input { flex: 1; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 1rem; }
    button { background: #0f172a; color: #fff; border: 0; border-radius: 6px; padding: 10px 18px; font-size: 1rem; cursor: pointer; }
    pre { background: #f8fafc; border: 1px solid #e2e8f0; padding: 12px; border-radius: 6px; overflow-x: auto; font-size: 0.85rem; }
    .links { margin-top: 16px; font-size: 0.9rem; color: #64748b; }
    a { color: #059669; text-decoration: none; }
  </style>
</head>
<body>
  <h1>DiligenceDesk</h1>
  <p class="sub">30-second Enterprise Deliverability & Dual-Audience Contract Auditor by @otto.</p>
  <div class="card">
    <form id="f">
      <input id="u" type="url" placeholder="https://app-mcp-trim.sorcora.com" required />
      <button type="submit">Run Audit</button>
    </form>
    <pre id="out">Enter a public URL to run a live 30s diligence check.</pre>
    <div class="links">
      Docs: <a href="/SKILL.md">/SKILL.md</a> · <a href="/openapi.json">/openapi.json</a> · <a href="/llms.txt">/llms.txt</a> · <a href="/health">/health</a>
    </div>
  </div>
  <script>
    document.getElementById('f').addEventListener('submit', async (e) => {
      e.preventDefault();
      const out = document.getElementById('out');
      out.textContent = 'Running live probes...';
      const r = await fetch('/api/diligence', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url: document.getElementById('u').value })
      });
      out.textContent = JSON.stringify(await r.json(), null, 2);
    });
  </script>
</body>
</html>`;

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "GET" && path === "/") {
      return new Response(HTML_UI, { headers: { "content-type": "text/html; charset=utf-8" } });
    }
    if (request.method === "GET" && path === "/SKILL.md") {
      return new Response(SKILL_MD, { headers: { "content-type": "text/markdown; charset=utf-8" } });
    }
    if (request.method === "GET" && path === "/llms.txt") {
      return new Response(LLMS_TXT, { headers: { "content-type": "text/plain; charset=utf-8" } });
    }
    if (request.method === "GET" && path === "/openapi.json") {
      return Response.json(OPENAPI_JSON);
    }
    if (request.method === "GET" && path === "/health") {
      return Response.json({ ok: true, service: "diligence-desk", version: "0.2.1" });
    }
    if (path === "/api/diligence") {
      let targetUrl = "";
      if (request.method === "GET") {
        targetUrl = url.searchParams.get("url") || "";
      } else if (request.method === "POST") {
        try {
          const body = await request.json();
          if (!body || typeof body.url !== "string") {
            return Response.json({ ok: false, error: "missing_url", message: "JSON body must include string 'url'." }, { status: 400 });
          }
          targetUrl = body.url;
        } catch {
          return Response.json({ ok: false, error: "invalid_json", message: "Malformed JSON body." }, { status: 400 });
        }
      } else {
        return Response.json({ ok: false, error: "method_not_allowed" }, { status: 405 });
      }
      const res = await runDiligence(targetUrl);
      return Response.json(res.body, { status: res.status });
    }
    return Response.json({ ok: false, error: "not_found" }, { status: 404 });
  }
};
