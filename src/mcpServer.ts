import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { computeSalaryBenchmark } from './normalizer.js';
import { searchRemoteJobs } from './sources.js';

export interface McpServerOptions {
  onBillableJobs?: (count: number) => Promise<{ chargedCount: number; reason?: string }>;
}

/**
 * Builds an MCP server exposing read-only remote job search and USD salary benchmarking tools.
 */
export function createRemoteJobsMcpServer(options?: McpServerOptions): McpServer {
  const server = new McpServer({
    name: 'caliberfoundry-remote-jobs-aggregator',
    version: '1.0.0',
  });

  server.registerTool(
    'search_remote_jobs',
    {
      title: 'Search Remote Jobs Across 6 Boards',
      description: 'Use when searching current remote job openings or sourcing candidate market leads. Fetches, deduplicates, and normalizes postings across Remotive, Himalayas, Arbeitnow, Jobicy, RemoteOK, and WeWorkRemotely with annualized USD salary ranges.',
      inputSchema: {
        query: z.string().optional().describe('Keyword, role, or stack filter (e.g. typescript, python, security).'),
        category: z.string().optional().describe('Optional department/category filter.'),
        location: z.string().optional().describe('Optional region/location filter (e.g. Worldwide, Europe, USA).'),
        minSalaryUsd: z.number().int().min(0).max(1000000).optional().describe('Minimum annualized USD salary.'),
        maxJobs: z.number().int().min(1).max(100).optional().default(20).describe('Max unique jobs to return.'),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ query, category, location, minSalaryUsd, maxJobs }) => {
      const result = await searchRemoteJobs({ query, category, location, minSalaryUsd, maxJobs });
      if (options?.onBillableJobs && result.jobs.length > 0) {
        const billing = await options.onBillableJobs(result.jobs.length);
        if (billing.chargedCount < 1) {
          return {
            isError: true,
            content: [{ type: 'text', text: JSON.stringify({ error: 'charge_limit_reached', reason: billing.reason }) }],
          };
        }
        result.jobs = result.jobs.slice(0, billing.chargedCount);
      }

      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.registerTool(
    'get_remote_salary_benchmark',
    {
      title: 'Benchmark Remote Salaries & Tech Stack Demand',
      description: 'Use when estimating remote compensation bands. Samples live job postings for a role or stack query and returns annualized USD salary quartiles (min, median, p75, max) plus top extracted skills.',
      inputSchema: {
        query: z.string().min(1).describe('Role or stack query to benchmark (e.g. typescript, devops, python).'),
        maxSampleSize: z.number().int().min(10).max(200).optional().default(60).describe('Max jobs to include in benchmark.'),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ query, maxSampleSize }) => {
      const { jobs, totalFetched, boardErrors } = await searchRemoteJobs({ query, maxJobs: maxSampleSize });
      if (options?.onBillableJobs && jobs.length > 0) {
        const billing = await options.onBillableJobs(1);
        if (billing.chargedCount < 1) {
          return {
            isError: true,
            content: [{ type: 'text', text: JSON.stringify({ error: 'charge_limit_reached', reason: billing.reason }) }],
          };
        }
      }

      const benchmark = computeSalaryBenchmark(query, jobs);
      return {
        content: [{ type: 'text', text: JSON.stringify({ benchmark, totalFetched, boardErrors }, null, 2) }],
      };
    }
  );

  return server;
}
