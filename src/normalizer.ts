import type { NormalizedRemoteJob, RawJobItem, SalaryBenchmarkResult, SearchRemoteJobsOptions } from './types.js';

const TECH_PATTERNS: ReadonlyArray<[string, RegExp]> = [
  ['TypeScript', /\btypescript\b/i],
  ['JavaScript', /\bjavascript\b|\bnode\.?js\b/i],
  ['Python', /\bpython\b|\bfastapi\b|\bdjango\b/i],
  ['React', /\breact\b|\breact\.js\b/i],
  ['Next.js', /\bnext\.?js\b/i],
  ['Go', /\bgolang\b|\bgo developer\b|\bgo engineer\b/i],
  ['Rust', /\brust\b|\btokio\b/i],
  ['Java', /\bjava\b|\bspring boot\b/i],
  ['PostgreSQL', /\bpostgres(?:ql)?\b/i],
  ['AWS', /\baws\b|\bamazon web services\b/i],
  ['Kubernetes', /\bkubernetes\b|\bk8s\b/i],
  ['Docker', /\bdocker\b/i],
  ['AI/LLM', /\bllm\b|\bopenai\b|\banthropic\b|\bclaude\b|\bgenai\b|\bmachine learning\b|\bmcp\b/i],
  ['WordPress', /\bwordpress\b|\bwoocommerce\b/i],
  ['Shopify', /\bshopify\b/i],
  ['GraphQL', /\bgraphql\b/i],
  ['Terraform', /\bterraform\b/i],
];

/**
 * Decodes basic XML/HTML entities and strips HTML tags into compact whitespace-normalized plain text.
 */
export function stripHtml(input: string | undefined | null): string {
  if (!input) return '';
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Builds a deterministic lowercase cross-board deduplication key from company and role title.
 */
export function buildDedupKey(company: string, title: string): string {
  const norm = (val: string) =>
    val
      .toLowerCase()
      .replace(/\(remote[^)]*\)/g, '')
      .replace(/\b(inc|llc|ltd|corp|gmbh|co)\b\.?/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .replace(/\s+/g, '-');
  return `${norm(company)}::${norm(title)}`;
}

/**
 * Parses salary ranges (annual, monthly, or hourly) into annualized USD integers.
 */
export function parseAnnualSalaryUsd(
  salaryRaw: string | null | undefined,
  explicitMin?: number | null,
  explicitMax?: number | null,
  currencyHint?: string | null
): { salaryMinUsd: number | null; salaryMaxUsd: number | null } {
  const currency = (currencyHint || salaryRaw || 'USD').toUpperCase();
  const isUsd = /USD|\$|US\b/.test(currency) || (!/EUR|€|GBP|£|CAD|AUD|PLN|INR/.test(currency) && (explicitMin ?? 0) > 0);

  if (explicitMin && explicitMin > 0 && isUsd) {
    const min = Math.round(explicitMin);
    const max = explicitMax && explicitMax >= min ? Math.round(explicitMax) : min;
    if (min >= 15000 && max <= 1200000) {
      return { salaryMinUsd: min, salaryMaxUsd: max };
    }
  }

  if (!salaryRaw) return { salaryMinUsd: null, salaryMaxUsd: null };
  if (/EUR|€|GBP|£|CAD|AUD|PLN|INR/i.test(salaryRaw) && !/\$|USD/i.test(salaryRaw)) {
    return { salaryMinUsd: null, salaryMaxUsd: null };
  }

  const multiplier = /hour|\/\s*hr|\/\s*h\b/i.test(salaryRaw)
    ? 2080
    : /month|\/\s*mo\b/i.test(salaryRaw)
      ? 12
      : /week|\/\s*wk\b/i.test(salaryRaw)
        ? 52
        : 1;

  const nums: number[] = [];
  const tokenRe = /\$?\s*(\d+(?:[.,]\d+)?)\s*(k)?/gi;
  for (const m of salaryRaw.matchAll(tokenRe)) {
    const rawNum = Number(m[1].replace(/,/g, ''));
    if (!Number.isFinite(rawNum) || rawNum <= 0) continue;
    const scaled = m[2] ? rawNum * 1000 : rawNum;
    const annualized = Math.round(scaled * multiplier);
    if (annualized >= 15000 && annualized <= 1200000) {
      nums.push(annualized);
    }
  }

  if (nums.length === 0) return { salaryMinUsd: null, salaryMaxUsd: null };
  const minVal = Math.min(...nums);
  const maxVal = Math.max(...nums);
  return { salaryMinUsd: minVal, salaryMaxUsd: maxVal };
}

/**
 * Extracts standardized tech-stack labels from role title, tags, and description text.
 */
export function extractTechStack(title: string, tags: string[], descriptionText: string): string[] {
  const haystack = `${title} ${tags.join(' ')} ${descriptionText.slice(0, 2500)}`;
  const found: string[] = [];
  for (const [label, regex] of TECH_PATTERNS) {
    if (regex.test(haystack)) found.push(label);
  }
  return found;
}

/**
 * Normalizes, filters, deduplicates, and caps raw remote job listings across boards.
 */
export function normalizeAndFilterJobs(
  rawJobs: RawJobItem[],
  options: Pick<SearchRemoteJobsOptions, 'query' | 'category' | 'location' | 'minSalaryUsd' | 'deduplicate' | 'maxJobs'>
): NormalizedRemoteJob[] {
  const nowIso = new Date().toISOString();
  const q = options.query?.trim().toLowerCase() ?? '';
  const cat = options.category?.trim().toLowerCase() ?? '';
  const loc = options.location?.trim().toLowerCase() ?? '';
  const dedup = options.deduplicate ?? true;
  const maxJobs = options.maxJobs ?? 25;

  const merged = new Map<string, NormalizedRemoteJob>();
  const unmerged: NormalizedRemoteJob[] = [];

  for (const raw of rawJobs) {
    if (!raw.title.trim() || !raw.sourceUrl.trim()) continue;
    const { salaryMinUsd, salaryMaxUsd } = parseAnnualSalaryUsd(raw.salaryRaw, raw.salaryMinUsd, raw.salaryMaxUsd);
    const techStack = extractTechStack(raw.title, raw.tags, raw.descriptionText);

    const searchBlob = `${raw.title} ${raw.company} ${raw.category} ${raw.location} ${raw.tags.join(' ')} ${techStack.join(' ')} ${raw.descriptionText.slice(0, 1500)}`.toLowerCase();
    if (q && !q.split(/\s+/).every((term) => searchBlob.includes(term))) continue;
    if (cat && !`${raw.category} ${raw.tags.join(' ')}`.toLowerCase().includes(cat)) continue;
    if (loc && !raw.location.toLowerCase().includes(loc)) continue;
    if (typeof options.minSalaryUsd === 'number' && options.minSalaryUsd > 0) {
      if (!salaryMinUsd || salaryMinUsd < options.minSalaryUsd) continue;
    }

    const dedupKey = buildDedupKey(raw.company || 'unknown', raw.title);
    const entry: NormalizedRemoteJob = {
      dedupKey,
      title: raw.title.trim(),
      company: raw.company.trim() || 'Unknown',
      primarySource: raw.source,
      sources: [raw.source],
      sourceUrl: raw.sourceUrl.trim(),
      applyUrl: raw.applyUrl.trim() || raw.sourceUrl.trim(),
      location: raw.location.trim() || 'Worldwide',
      jobType: raw.jobType.trim() || 'Full-Time',
      category: raw.category.trim() || 'General',
      salaryRaw: raw.salaryRaw,
      salaryMinUsd,
      salaryMaxUsd,
      techStack,
      tags: Array.from(new Set(raw.tags.map((t) => t.trim()).filter(Boolean))).slice(0, 12),
      publishedAt: raw.publishedAt || nowIso,
      scrapedAt: nowIso,
    };

    if (!dedup) {
      unmerged.push(entry);
      continue;
    }

    const existing = merged.get(dedupKey);
    if (!existing) {
      merged.set(dedupKey, entry);
    } else {
      if (!existing.sources.includes(raw.source)) existing.sources.push(raw.source);
      if (!existing.salaryMinUsd && entry.salaryMinUsd) {
        existing.salaryRaw = entry.salaryRaw;
        existing.salaryMinUsd = entry.salaryMinUsd;
        existing.salaryMaxUsd = entry.salaryMaxUsd;
      }
      existing.techStack = Array.from(new Set([...existing.techStack, ...entry.techStack]));
      existing.tags = Array.from(new Set([...existing.tags, ...entry.tags])).slice(0, 12);
    }
  }

  const combined = dedup ? Array.from(merged.values()) : unmerged;
  combined.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  return combined.slice(0, maxJobs);
}

/**
 * Computes annual USD salary quartiles and board/skill distribution across normalized jobs.
 */
export function computeSalaryBenchmark(query: string, jobs: NormalizedRemoteJob[]): SalaryBenchmarkResult {
  const midpoints = jobs
    .filter((j) => typeof j.salaryMinUsd === 'number' && j.salaryMinUsd > 0)
    .map((j) => Math.round(((j.salaryMinUsd ?? 0) + (j.salaryMaxUsd ?? j.salaryMinUsd ?? 0)) / 2))
    .sort((a, b) => a - b);

  const percentile = (arr: number[], p: number): number | null => {
    if (arr.length === 0) return null;
    const idx = Math.min(arr.length - 1, Math.floor((arr.length - 1) * p));
    return arr[idx];
  };

  const skillCounts = new Map<string, number>();
  const boardCounts: Record<string, number> = {};
  for (const job of jobs) {
    for (const s of job.sources) boardCounts[s] = (boardCounts[s] ?? 0) + 1;
    for (const skill of job.techStack) skillCounts.set(skill, (skillCounts.get(skill) ?? 0) + 1);
  }

  return {
    query: query || '*',
    totalMatchingJobs: jobs.length,
    jobsWithSalary: midpoints.length,
    minAnnualUsd: midpoints.length > 0 ? midpoints[0] : null,
    medianAnnualUsd: percentile(midpoints, 0.5),
    p75AnnualUsd: percentile(midpoints, 0.75),
    maxAnnualUsd: midpoints.length > 0 ? midpoints[midpoints.length - 1] : null,
    topTechStack: Array.from(skillCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([skill, count]) => ({ skill, count })),
    boardBreakdown: boardCounts,
  };
}
