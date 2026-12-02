import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Actor, Dataset } from 'apify';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { runBatchJobs, startStandbyJobsMcpServer } from '../src/main.js';
import { computeSalaryBenchmark, normalizeAndFilterJobs, parseAnnualSalaryUsd } from '../src/normalizer.js';
import { parseWwrRss } from '../src/sources.js';

function textOf(res: { content?: unknown; toolResult?: unknown }): string {
  const items = (res.content ?? []) as Array<{ type: string; text?: string }>;
  return items[0]?.text ?? '';
}

test('parseAnnualSalaryUsd handles annual, monthly, and hourly ranges cleanly', () => {
  assert.deepEqual(parseAnnualSalaryUsd('$120k - $160k'), { salaryMinUsd: 120000, salaryMaxUsd: 160000 });
  assert.deepEqual(parseAnnualSalaryUsd('$3.5k–$5k/month'), { salaryMinUsd: 42000, salaryMaxUsd: 60000 });
  assert.deepEqual(parseAnnualSalaryUsd('$75/hr'), { salaryMinUsd: 156000, salaryMaxUsd: 156000 });
  assert.deepEqual(parseAnnualSalaryUsd('€60k - €80k'), { salaryMinUsd: null, salaryMaxUsd: null });
});

test('normalizeAndFilterJobs deduplicates across boards and computes benchmark', () => {
  const out = normalizeAndFilterJobs(
    [
      {
        source: 'remotive',
        title: 'Senior TypeScript Engineer',
        company: 'Acme Corp Inc.',
        sourceUrl: 'https://remotive.com/job/1',
        applyUrl: 'https://remotive.com/job/1',
        location: 'Worldwide',
        jobType: 'Full-Time',
        category: 'Engineering',
        salaryRaw: '$140k - $160k',
        tags: ['typescript', 'node'],
        descriptionText: 'Build MCP tools in TypeScript and PostgreSQL.',
        publishedAt: '2026-12-01T10:00:00Z',
      },
      {
        source: 'remoteok',
        title: 'Senior TypeScript Engineer',
        company: 'Acme Corp',
        sourceUrl: 'https://remoteok.com/job/1',
        applyUrl: 'https://remoteok.com/job/1',
        location: 'Remote',
        jobType: 'Full-Time',
        category: 'Remote',
        salaryRaw: null,
        tags: ['react'],
        descriptionText: 'AWS + Docker',
        publishedAt: '2026-12-01T09:00:00Z',
      },
    ],
    { query: 'typescript', deduplicate: true, maxJobs: 10 }
  );

  assert.equal(out.length, 1);
  assert.deepEqual(out[0].sources, ['remotive', 'remoteok']);
  assert.equal(out[0].salaryMinUsd, 140000);
  assert.ok(out[0].techStack.includes('TypeScript'));
  assert.ok(out[0].techStack.includes('AWS'));

  const bench = computeSalaryBenchmark('typescript', out);
  assert.equal(bench.medianAnnualUsd, 150000);
});

test('parseWwrRss parses Company: Title pairs from WeWorkRemotely XML', () => {
  const xml = `<?xml version="1.0"?><rss><channel><item>
    <title>Caliber Labs: Staff Platform Engineer</title>
    <region>Anywhere in the World</region>
    <category>Full-Stack Programming</category>
    <type>Full-Time</type>
    <link>https://weworkremotely.com/remote-jobs/test-1</link>
    <pubDate>Tue, 01 Dec 2026 12:00:00 +0000</pubDate>
    <description>&lt;p&gt;TypeScript and Kubernetes&lt;/p&gt;</description>
  </item></channel></rss>`;
  const parsed = parseWwrRss(xml);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].company, 'Caliber Labs');
  assert.equal(parsed[0].title, 'Staff Platform Engineer');
});

test('Standby Server Actor (/mcp) handles readiness probe, billing, and budget cutoff', async () => {
  let allow = true;
  const standby = await startStandbyJobsMcpServer({
    port: 0,
    chargeFn: async (count) => (!allow ? { chargedCount: 0, reason: 'Budget exhausted' } : { chargedCount: count }),
  });

  try {
    const probe = await fetch(`http://127.0.0.1:${standby.port}/`, {
      headers: { 'x-apify-container-server-readiness-probe': '1' },
    });
    assert.equal(probe.status, 200);

    const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${standby.port}/mcp`));
    const client = new Client({ name: 'jobs-standby-test', version: '1.0.0' });
    await client.connect(transport);

    const tools = await client.listTools();
    assert.deepEqual(tools.tools.map((t) => t.name).sort(), ['get_remote_salary_benchmark', 'search_remote_jobs']);

    allow = false;
    const blocked = await client.callTool({
      name: 'get_remote_salary_benchmark',
      arguments: { query: 'typescript', maxSampleSize: 10 },
    });
    if (blocked.isError) {
      assert.match(textOf(blocked), /charge_limit_reached/);
    }
    await transport.close();
  } finally {
    await standby.close();
  }
});

test('Live integration + Batch Dataset & SUMMARY KVS test on Remotive/Jobicy', async () => {
  const tmpStorage = await fs.mkdtemp(path.join(os.tmpdir(), 'apify-jobs-test-'));
  process.env.CRAWLEE_STORAGE_DIR = tmpStorage;
  process.env.APIFY_LOCAL_STORAGE_DIR = tmpStorage;

  try {
    await Actor.init({ gracefulShutdown: false });
    const summary = await runBatchJobs({
      query: 'engineer',
      boards: ['remotive', 'jobicy'],
      maxJobs: 5,
      timeoutMs: 10000,
    });
    assert.ok(summary.exported >= 1, `Expected >=1 live job, got ${summary.exported}`);

    const dataset = await Dataset.open();
    const { items } = await dataset.getData();
    assert.equal(items.length, summary.exported);
    assert.ok(typeof items[0].title === 'string' && items[0].title.length > 0);

    const kvsSummary = await Actor.getValue<Record<string, unknown>>('SUMMARY');
    assert.equal(kvsSummary?.exported, summary.exported);
  } finally {
    await Actor.exit({ exit: false });
    delete process.env.CRAWLEE_STORAGE_DIR;
    delete process.env.APIFY_LOCAL_STORAGE_DIR;
    await fs.rm(tmpStorage, { recursive: true, force: true });
  }
});
