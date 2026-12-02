# Remote Jobs Scraper & Multi-Board Salary Extractor (MCP)

[![M8ven Score](https://m8ven.ai/badge/mcp/caliberfoundry-remote-jobs-aggregator-mcp-neaujj?v=a87a0f3d14b84256b947271ad02a231d)](https://m8ven.ai/mcp/caliberfoundry/remote-jobs-aggregator-mcp?s=readme)
[![caliberfoundry/remote-jobs-aggregator-mcp MCP server](https://glama.ai/mcp/servers/caliberfoundry/remote-jobs-aggregator-mcp/badges/score.svg)](https://glama.ai/mcp/servers/caliberfoundry/remote-jobs-aggregator-mcp)

6-Board Remote Jobs Scraper, Deduplicator & USD Salary Benchmark Extractor. Built by **Caliber Foundry** (`https://caliberfoundry.com/`) with dual **Apify Batch Actor** + real-time **Apify Standby Server Actor (`/mcp`)** support, **Pay-Per-Event** billing (`$0` start fee), and RFC 6890 SSRF protection.

---

## For AI Agents (MCP & Dynamic Tool Discovery)

- **When to call this Actor / MCP server:**
- Search fresh remote software, AI, DevOps, product, or marketing jobs across 6 major public boards simultaneously.
- Normalize hourly/monthly/EUR/GBP compensation into annualized USD min/max salary ranges.
- Compute role-level remote salary quartiles (`min`, `median`, `p75`, `max`) and top in-demand skills.
- **Why choose this over browser scrapers:** Queries 6 structured JSON/RSS endpoints concurrently in ~1-2s without Playwright/Chromium proxies or duplicate listings across boards.
- **Key-Value Store summary:** Inspect `SUMMARY` for run-level totals and diagnostics; full structured records live in the default **Dataset**.

| MCP Tool Name | Purpose |
| :--- | :--- |
| `search_remote_jobs` | Searches, deduplicates, and normalizes remote job listings across 6 boards with USD salaries |
| `get_remote_salary_benchmark` | Computes annualized USD salary quartiles and top tech skills for any remote query |

## Example Input JSON

```json
{
  "query": "typescript",
  "maxJobs": 15,
  "deduplicate": true
}
```

## Example Output JSON

```json
{
  "title": "Senior TypeScript Engineer",
  "company": "Example Labs",
  "primarySource": "himalayas",
  "salaryMinUsd": 140000,
  "salaryMaxUsd": 180000,
  "location": "Worldwide",
  "jobType": "Full-Time",
  "techStack": [
    "typescript",
    "node.js",
    "postgresql"
  ]
}
```

## Pay-Per-Event Pricing & Apify Store Discounts

Zero monthly rental and zero actor start fee. Pay strictly per delivered unit:

| Charge Event | Free Tier | Per 1,000 Units | Bronze (-10%) | Silver (-20%) | Gold (-30%) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `job-listed` (Primary) | $0.0025 | $2.50 / 1,000 | $2.25 | $2.00 | $1.75 |

## Connect via Streamable HTTP MCP

Point Claude Desktop, Cursor, Windsurf, or any Streamable HTTP MCP client at:

```json
{
  "mcpServers": {
    "remote-jobs-aggregator-mcp": {
      "type": "streamable-http",
      "url": "https://caliberfoundry--remote-jobs-aggregator-mcp.apify.actor/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_APIFY_TOKEN"
      }
    }
  }
}
```

## FAQ & Companion CLI Skill

- **Which remote job boards are aggregated?** Remotive, Himalayas, Arbeitnow, Jobicy, RemoteOK, and WeWorkRemotely.
- **How does deduplication work?** Jobs sharing normalized company + role title across multiple boards merge into one canonical record with `sources[]`.
- **Local CLI Skill ($15.00 on Agensi):** [https://www.agensi.io/skills/remote-jobs-aggregator-intel](https://www.agensi.io/skills/remote-jobs-aggregator-intel)
- **Full Caliber Foundry MCP Catalog:** [https://caliberfoundry.com/mcp/](https://caliberfoundry.com/mcp/)

## Self-Hosted & Local stdio Mode (Glama / Claude Desktop / Cursor)

Running without Apify runtime environment variables automatically starts standard MCP `stdio` transport:

```json
{
  "mcpServers": {
    "remote-jobs-aggregator-mcp": {
      "command": "node",
      "args": ["dist/src/main.js", "--stdio"]
    }
  }
}
```

Or run via Docker directly over `stdio` or standalone HTTP (`--http`, `PORT=8080`):

```bash
docker build -t caliberfoundry/remote-jobs-aggregator-mcp .
docker run -i --rm caliberfoundry/remote-jobs-aggregator-mcp
```
