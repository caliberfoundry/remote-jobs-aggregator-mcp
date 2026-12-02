# Remote Jobs Aggregator & Salary Intel (Batch + Standby MCP)

[![M8ven Score](https://m8ven.ai/badge/mcp/caliberfoundry-remote-jobs-aggregator-mcp-neaujj?v=a87a0f3d14b84256b947271ad02a231d)](https://m8ven.ai/mcp/caliberfoundry/remote-jobs-aggregator-mcp?s=readme)

Aggregate, deduplicate, and normalize remote job listings from **6 live public remote job boards** in a single fast HTTP run — no browser overhead, no proxies required.

Built by **Caliber Foundry** (`https://caliberfoundry.com/`). Works both as a scheduled **Apify Batch Actor** and as a real-time **Apify Server Actor (`/mcp`)** via `https://caliberfoundry--remote-jobs-aggregator-mcp.apify.actor/mcp`.

## Supported Sources

| Source | Feed Type | Notes |
| :--- | :--- | :--- |
| **Remotive** | Public JSON API | Full tech categories, tags, and compensation strings |
| **Himalayas** | Public JSON API | Structured `minSalary` / `maxSalary`, seniority, timezone restrictions |
| **Arbeitnow** | Public JSON API | European + global remote engineering roles (`remote: true` prioritized) |
| **Jobicy** | Public JSON API v2 | Global remote roles with industry & seniority labels |
| **RemoteOK** | Public JSON API | Preserves canonical `remoteok.com` attribution links |
| **WeWorkRemotely** | Public RSS Feed | Extracts company + title pairs, region, category, and apply links |

## Key Features

1. **Cross-Board Deduplication:** Merges duplicate postings (`normalizedCompany + normalizedTitle`) into one clean row while tracking every `sources` board where the listing appeared.
2. **Annualized USD Salary Normalization:** Parses annual (`$120k–$160k`), monthly (`$4k/month` -> `×12`), and hourly (`$75/hr` -> `×2080`) ranges into structured `salaryMinUsd` and `salaryMaxUsd` integers.
3. **Tech-Stack Detection:** Automatically tags TypeScript, Python, React, Next.js, Go, Rust, AWS, Kubernetes, LLM/AI, Postgres, WordPress, Shopify, and more from titles, tags, and descriptions.
4. **Standby MCP Server (`/mcp`):** Exposes two read-only tools for Claude, Cursor, Windsurf, and OpenAI Agents:
   - `search_remote_jobs`
   - `get_remote_salary_benchmark`

## Pricing (Pay-Per-Event)

| Tier | `job-listed` Price | Per 1,000 Unique Jobs |
| :--- | :--- | :--- |
| Free | `$0.0025` | `$2.50` |
| Starter (Bronze) | `$0.00225` | `$2.25` |
| Scale (Silver) | `$0.0020` | `$2.00` |
| Business (Gold) | `$0.00175` | `$1.75` |

## Example MCP Client Configuration

```json
{
  "mcpServers": {
    "remote-jobs-aggregator": {
      "type": "streamable-http",
      "url": "https://caliberfoundry--remote-jobs-aggregator-mcp.apify.actor/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_APIFY_TOKEN"
      }
    }
  }
}
```
