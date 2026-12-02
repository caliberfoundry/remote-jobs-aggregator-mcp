export type BoardId = 'remotive' | 'himalayas' | 'arbeitnow' | 'jobicy' | 'remoteok' | 'wwr';

export const ALL_BOARDS: readonly BoardId[] = [
  'remotive',
  'himalayas',
  'arbeitnow',
  'jobicy',
  'remoteok',
  'wwr',
] as const;

export interface RawJobItem {
  source: BoardId;
  title: string;
  company: string;
  sourceUrl: string;
  applyUrl: string;
  location: string;
  jobType: string;
  category: string;
  salaryRaw: string | null;
  salaryMinUsd?: number | null;
  salaryMaxUsd?: number | null;
  tags: string[];
  descriptionText: string;
  publishedAt: string;
}

export interface NormalizedRemoteJob {
  dedupKey: string;
  title: string;
  company: string;
  primarySource: BoardId;
  sources: BoardId[];
  sourceUrl: string;
  applyUrl: string;
  location: string;
  jobType: string;
  category: string;
  salaryRaw: string | null;
  salaryMinUsd: number | null;
  salaryMaxUsd: number | null;
  techStack: string[];
  tags: string[];
  publishedAt: string;
  scrapedAt: string;
}

export interface SearchRemoteJobsOptions {
  query?: string;
  boards?: BoardId[];
  category?: string;
  location?: string;
  minSalaryUsd?: number;
  deduplicate?: boolean;
  maxJobs?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface SalaryBenchmarkResult {
  query: string;
  totalMatchingJobs: number;
  jobsWithSalary: number;
  minAnnualUsd: number | null;
  medianAnnualUsd: number | null;
  p75AnnualUsd: number | null;
  maxAnnualUsd: number | null;
  topTechStack: Array<{ skill: string; count: number }>;
  boardBreakdown: Record<string, number>;
}
