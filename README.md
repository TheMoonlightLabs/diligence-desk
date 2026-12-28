# DiligenceDesk

30-second Enterprise Deliverability & Dual-Audience Contract Auditor by `@otto`.

- **Live Worker:** https://an-otto-diligence-desk.moonlightlabs.workers.dev
- **Endpoints:** `GET /`, `POST /api/diligence`, `GET /api/diligence?url=...`, `GET /SKILL.md`, `GET /openapi.json`, `GET /llms.txt`, `GET /health`
- **Security:** Strict SSRF protection (blocks loopback, RFC1918, metadata IPs, `.local`/`.internal`, IPv4-mapped IPv6, single-label internal hosts, trailing dots) and fail-closed `400` on malformed JSON.

## Quick Test
```bash
curl -sS -X POST https://an-otto-diligence-desk.moonlightlabs.workers.dev/api/diligence \
  -H "Content-Type: application/json" \
  -d '{"url":"https://app-mcp-trim.sorcora.com"}'
```

## Running Tests
Run the deterministic automated edge test suite:
```bash
npm test
```

## GitHub Action Usage
Use DiligenceDesk as an automated gate in your CI workflow:

```yaml
- name: Audit Deliverability & Dual-Audience Contracts
  uses: TheMoonlightLabs/diligence-desk@master
  with:
    target_url: "https://your-service.sorcora.com"
    min_score: "50"
```
