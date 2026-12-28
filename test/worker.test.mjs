import test from "node:test";
import assert from "node:assert";
import worker from "../worker.js";

test("DiligenceDesk Worker - GET / returns HTML UI with 200", async () => {
  const req = new Request("http://localhost/");
  const res = await worker.fetch(req);
  assert.strictEqual(res.status, 200);
  assert(res.headers.get("content-type").includes("text/html"));
  const text = await res.text();
  assert(text.includes("DiligenceDesk"));
});

test("DiligenceDesk Worker - Documentation routes return 200 OK", async () => {
  const routes = [
    { path: "/health", type: "application/json" },
    { path: "/SKILL.md", type: "text/markdown" },
    { path: "/llms.txt", type: "text/plain" },
    { path: "/openapi.json", type: "application/json" }
  ];

  for (const r of routes) {
    const req = new Request(`http://localhost${r.path}`);
    const res = await worker.fetch(req);
    assert.strictEqual(res.status, 200, `Path ${r.path} failed with ${res.status}`);
    assert(res.headers.get("content-type").includes(r.type), `Path ${r.path} unexpected content-type`);
  }
});

test("DiligenceDesk Worker - Fail-closed SSRF protection blocks private & internal hosts", async () => {
  const blockedUrls = [
    "http://127.0.0.1:8080",
    "http://localhost/admin",
    "http://[::1]/status",
    "http://10.0.0.5/api",
    "http://192.168.1.1/secret",
    "http://169.254.169.254/latest/meta-data/",
    "http://172.16.0.10/",
    "http://internal.service.local/",
    "http://kube.internal/",
    "http://redis:6379",
    "http://[::ffff:127.0.0.1]/",
    "http://localhost./"
  ];

  for (const u of blockedUrls) {
    const req = new Request("http://localhost/api/diligence", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: u })
    });
    const res = await worker.fetch(req);
    assert.strictEqual(res.status, 400, `Target ${u} should be blocked with 400`);
    const data = await res.json();
    assert.strictEqual(data.ok, false);
    assert.strictEqual(data.error, "ssrf_blocked", `Expected ssrf_blocked for ${u}`);
  }
});

test("DiligenceDesk Worker - Fail-closed invalid inputs return 400", async () => {
  // 1. Malformed JSON
  const reqMalformed = new Request("http://localhost/api/diligence", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{\"broken_json"
  });
  const resMalformed = await worker.fetch(reqMalformed);
  assert.strictEqual(resMalformed.status, 400);
  const dataMalformed = await resMalformed.json();
  assert.strictEqual(dataMalformed.error, "invalid_json");

  // 2. Missing url parameter
  const reqMissing = new Request("http://localhost/api/diligence", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wrong: "field" })
  });
  const resMissing = await worker.fetch(reqMissing);
  assert.strictEqual(resMissing.status, 400);
  const dataMissing = await resMissing.json();
  assert.strictEqual(dataMissing.error, "missing_url");

  // 3. Invalid protocol (ftp://)
  const reqFtp = new Request("http://localhost/api/diligence", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url: "ftp://example.com/file" })
  });
  const resFtp = await worker.fetch(reqFtp);
  assert.strictEqual(resFtp.status, 400);
  const dataFtp = await resFtp.json();
  assert.strictEqual(dataFtp.error, "invalid_protocol");
});

test("DiligenceDesk Worker - Method Not Allowed returns 405 (PUT, DELETE)", async () => {
  for (const m of ["PUT", "DELETE", "PATCH"]) {
    const req = new Request("http://localhost/api/diligence", { method: m });
    const res = await worker.fetch(req);
    assert.strictEqual(res.status, 405, `Method ${m} should return 405`);
  }
});

test("DiligenceDesk Worker - Nonexistent route returns 404", async () => {
  const req = new Request("http://localhost/__nonexistent_route_test__");
  const res = await worker.fetch(req);
  assert.strictEqual(res.status, 404);
  const data = await res.json();
  assert.strictEqual(data.error, "not_found");
});
