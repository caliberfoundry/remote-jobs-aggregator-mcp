import { normalizeAndFilterJobs, stripHtml } from './normalizer.js';
import { ALL_BOARDS, type BoardId, type NormalizedRemoteJob, type RawJobItem, type SearchRemoteJobsOptions } from './types.js';

const USER_AGENT = 'CaliberFoundryRemoteJobsBot/1.0 (+https://caliberfoundry.com)';

function isoOrNow(raw: string | number | undefined | null): string {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = raw > 1e12 ? raw : raw * 1000;
    return new Date(ms).toISOString();
  }
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  return new Date().toISOString();
}

/**
 * Parses WeWorkRemotely public RSS XML <item> blocks without external XML dependencies.
 */
export function parseWwrRss(xml: string): RawJobItem[] {
  const items: RawJobItem[] = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/gi;
  const tagValue = (block: string, tag: string): string => {
    const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
    return stripHtml(m?.[1] ?? '');
  };

  for (const m of xml.matchAll(itemRe)) {
    const block = m[1];
    const fullTitle = tagValue(block, 'title');
    const link = tagValue(block, 'link') || tagValue(block, 'guid');
    if (!fullTitle || !link) continue;

    const colonIdx = fullTitle.indexOf(':');
    const company = colonIdx > 0 ? fullTitle.slice(0, colonIdx).trim() : 'Unknown';
    const title = colonIdx > 0 ? fullTitle.slice(colonIdx + 1).trim() : fullTitle;
    const region = tagValue(block, 'region') || 'Worldwide';
    const category = tagValue(block, 'category') || 'Remote';
    const jobType = tagValue(block, 'type') || 'Full-Time';
    const skills = tagValue(block, 'skills');
    const descriptionText = tagValue(block, 'description');

    items.push({
      source: 'wwr',
      title,
      company,
      sourceUrl: link,
      applyUrl: link,
      location: region,
      jobType,
      category,
      salaryRaw: null,
      tags: skills ? skills.split(',').map((s) => s.trim()).filter(Boolean) : [category],
      descriptionText,
      publishedAt: isoOrNow(tagValue(block, 'pubDate')),
    });
  }
  return items;
}

async function fetchJson<T>(url: string, timeoutMs: number, fetchImpl: typeof fetch): Promise<T> {
  const res = await fetchImpl(url, {
    headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
  return (await res.json()) as T;
}

async function fetchBoard(
  board: BoardId,
  query: string | undefined,
  timeoutMs: number,
  fetchImpl: typeof fetch
): Promise<RawJobItem[]> {
  if (board === 'remotive') {
    const qs = new URLSearchParams({ limit: '60' });
    if (query?.trim()) qs.set('search', query.trim());
    const data = await fetchJson<{ jobs?: Array<Record<string, unknown>> }>(
      `https://remotive.com/api/remote-jobs?${qs.toString()}`,
      timeoutMs,
      fetchImpl
    );
    return (data.jobs ?? []).map((j) => ({
      source: 'remotive',
      title: String(j.title ?? ''),
      company: String(j.company_name ?? ''),
      sourceUrl: String(j.url ?? ''),
      applyUrl: String(j.url ?? ''),
      location: String(j.candidate_required_location ?? 'Worldwide'),
      jobType: String(j.job_type ?? 'full_time'),
      category: String(j.category ?? 'General'),
      salaryRaw: typeof j.salary === 'string' && j.salary.trim() ? j.salary.trim() : null,
      tags: Array.isArray(j.tags) ? j.tags.map(String) : [],
      descriptionText: stripHtml(String(j.description ?? '')),
      publishedAt: isoOrNow(String(j.publication_date ?? '')),
    }));
  }

  if (board === 'himalayas') {
    const data = await fetchJson<{ jobs?: Array<Record<string, unknown>> }>(
      'https://himalayas.app/jobs/api?limit=50',
      timeoutMs,
      fetchImpl
    );
    return (data.jobs ?? []).map((j) => {
      const minSal = typeof j.minSalary === 'number' ? j.minSalary : null;
      const maxSal = typeof j.maxSalary === 'number' ? j.maxSalary : null;
      const cur = typeof j.currency === 'string' ? j.currency : 'USD';
      const locs = Array.isArray(j.locationRestrictions) && j.locationRestrictions.length > 0
        ? j.locationRestrictions.map(String).join(', ')
        : 'Worldwide';
      const cats = Array.isArray(j.categories) ? j.categories.map(String) : [];
      return {
        source: 'himalayas',
        title: String(j.title ?? ''),
        company: String(j.companyName ?? ''),
        sourceUrl: String(j.guid ?? j.applicationLink ?? ''),
        applyUrl: String(j.applicationLink ?? j.guid ?? ''),
        location: locs,
        jobType: String(j.employmentType ?? 'Full-Time'),
        category: cats[0] ?? 'General',
        salaryRaw: minSal ? `${cur} ${minSal}${maxSal ? `-${maxSal}` : ''}` : null,
        salaryMinUsd: cur.toUpperCase() === 'USD' ? minSal : null,
        salaryMaxUsd: cur.toUpperCase() === 'USD' ? maxSal : null,
        tags: cats,
        descriptionText: stripHtml(String(j.description ?? j.excerpt ?? '')),
        publishedAt: isoOrNow(typeof j.pubDate === 'number' || typeof j.pubDate === 'string' ? j.pubDate : null),
      };
    });
  }

  if (board === 'arbeitnow') {
    const data = await fetchJson<{ data?: Array<Record<string, unknown>> }>(
      'https://www.arbeitnow.com/api/job-board-api',
      timeoutMs,
      fetchImpl
    );
    return (data.data ?? [])
      .filter((j) => j.remote === true)
      .map((j) => ({
        source: 'arbeitnow',
        title: String(j.title ?? ''),
        company: String(j.company_name ?? ''),
        sourceUrl: String(j.url ?? ''),
        applyUrl: String(j.url ?? ''),
        location: String(j.location ?? 'Europe / Remote'),
        jobType: Array.isArray(j.job_types) && j.job_types.length > 0 ? String(j.job_types[0]) : 'Full-Time',
        category: 'Remote',
        salaryRaw: null,
        tags: Array.isArray(j.tags) ? j.tags.map(String) : [],
        descriptionText: stripHtml(String(j.description ?? '')),
        publishedAt: isoOrNow(typeof j.created_at === 'number' ? j.created_at : null),
      }));
  }

  if (board === 'jobicy') {
    const qs = new URLSearchParams({ count: '50' });
    if (query?.trim()) qs.set('tag', query.trim().split(/\s+/)[0]);
    const data = await fetchJson<{ jobs?: Array<Record<string, unknown>> }>(
      `https://jobicy.com/api/v2/remote-jobs?${qs.toString()}`,
      timeoutMs,
      fetchImpl
    );
    return (data.jobs ?? []).map((j) => {
      const minSal = Number(j.annualSalaryMin ?? 0) || null;
      const maxSal = Number(j.annualSalaryMax ?? 0) || null;
      const cur = typeof j.salaryCurrency === 'string' ? j.salaryCurrency : 'USD';
      const inds = Array.isArray(j.jobIndustry) ? j.jobIndustry.map(String) : [];
      const types = Array.isArray(j.jobType) ? j.jobType.map(String) : [];
      return {
        source: 'jobicy',
        title: stripHtml(String(j.jobTitle ?? '')),
        company: stripHtml(String(j.companyName ?? '')),
        sourceUrl: String(j.url ?? ''),
        applyUrl: String(j.url ?? ''),
        location: String(j.jobGeo ?? 'Anywhere'),
        jobType: types[0] ?? 'Full-Time',
        category: inds[0] ?? 'General',
        salaryRaw: minSal ? `${cur} ${minSal}${maxSal ? `-${maxSal}` : ''}` : null,
        salaryMinUsd: cur.toUpperCase() === 'USD' ? minSal : null,
        salaryMaxUsd: cur.toUpperCase() === 'USD' ? maxSal : null,
        tags: [...inds, ...(j.jobLevel ? [String(j.jobLevel)] : [])],
        descriptionText: stripHtml(String(j.jobDescription ?? j.jobExcerpt ?? '')),
        publishedAt: isoOrNow(String(j.pubDate ?? '')),
      };
    });
  }

  if (board === 'remoteok') {
    const data = await fetchJson<Array<Record<string, unknown>>>('https://remoteok.com/api', timeoutMs, fetchImpl);
    return data
      .filter((j) => Boolean(j.position) && Boolean(j.url))
      .slice(0, 80)
      .map((j) => {
        const minSal = Number(j.salary_min ?? 0) || null;
        const maxSal = Number(j.salary_max ?? 0) || null;
        return {
          source: 'remoteok',
          title: stripHtml(String(j.position ?? '')),
          company: stripHtml(String(j.company ?? '')),
          sourceUrl: String(j.url ?? ''),
          applyUrl: String(j.url ?? ''), // Keep RemoteOK attribution URL per API TOS
          location: String(j.location ?? 'Worldwide') || 'Worldwide',
          jobType: 'Full-Time',
          category: 'Remote',
          salaryRaw: minSal ? `USD ${minSal}${maxSal ? `-${maxSal}` : ''}` : null,
          salaryMinUsd: minSal,
          salaryMaxUsd: maxSal,
          tags: Array.isArray(j.tags) ? j.tags.map(String) : [],
          descriptionText: stripHtml(String(j.description ?? '')),
          publishedAt: isoOrNow(String(j.date ?? '')),
        };
      });
  }

  const res = await fetchImpl('https://weworkremotely.com/remote-jobs.rss', {
    headers: { 'user-agent': USER_AGENT, accept: 'application/rss+xml, application/xml, text/xml' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from WWR RSS`);
  return parseWwrRss(await res.text());
}

/**
 * Fetches selected remote job boards in parallel, tolerating partial upstream failures,
 * and returns deduplicated normalized jobs along with per-board diagnostics.
 */
export async function searchRemoteJobs(options: SearchRemoteJobsOptions = {}): Promise<{
  jobs: NormalizedRemoteJob[];
  totalFetched: number;
  boardErrors: Record<string, string>;
}> {
  const boards = (options.boards?.length ? options.boards : [...ALL_BOARDS]).filter((b): b is BoardId =>
    ALL_BOARDS.includes(b)
  );
  const timeoutMs = options.timeoutMs ?? 10000;
  const fetchImpl = options.fetchImpl ?? fetch;

  const settled = await Promise.all(
    boards.map(async (board) => {
      try {
        const items = await fetchBoard(board, options.query, timeoutMs, fetchImpl);
        return { board, items, error: null as string | null };
      } catch (err) {
        return { board, items: [] as RawJobItem[], error: err instanceof Error ? err.message : String(err) };
      }
    })
  );

  const rawAll: RawJobItem[] = [];
  const boardErrors: Record<string, string> = {};
  for (const r of settled) {
    rawAll.push(...r.items);
    if (r.error) boardErrors[r.board] = r.error;
  }

  const jobs = normalizeAndFilterJobs(rawAll, {
    query: options.query,
    category: options.category,
    location: options.location,
    minSalaryUsd: options.minSalaryUsd,
    deduplicate: options.deduplicate,
    maxJobs: options.maxJobs ?? 25,
  });

  return { jobs, totalFetched: rawAll.length, boardErrors };
}
