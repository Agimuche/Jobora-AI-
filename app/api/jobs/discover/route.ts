import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyBearerAuth } from '@/lib/firebase-admin';
import { createJobFingerprint, isSafeExternalHttpUrl, sanitizeUntrustedText } from '@/lib/security';
import { classifyRemoteScope, classifySponsorship, detectJobRisk } from '@/lib/matching-engine';
import type { SponsorshipStatus, JobRiskFlag } from '@/lib/types';

const DiscoverSchema = z.object({
  keywords: z.array(z.string().max(100)).min(1).max(10),
  countries: z.array(z.string().max(80)).max(15).optional().default([]),
  excludedEmployers: z.array(z.string().max(100)).max(50).optional().default([]),
  sources: z.array(z.string().max(60)).optional().default(['RemoteOK', 'Arbeitnow', 'Remotive', 'Jobicy']),
  greenhouseBoards: z.array(z.string().max(80)).max(5).optional().default([]),
  leverBoards: z.array(z.string().max(80)).max(5).optional().default([]),
});

interface RawDiscoveredJob {
  fingerprint: string;
  title: string;
  company: string;
  location: string;
  country: string;
  remoteScope: 'international_remote' | 'country_remote' | 'hybrid' | 'onsite';
  employmentType: string;
  salaryText: string;
  source: string;
  applicationUrl: string;
  description: string;
  requiredSkills: string[];
  sponsorshipStatus: SponsorshipStatus;
  riskFlag: JobRiskFlag;
  discoveredAt: string;
}

async function fetchJsonSafe(url: string, timeoutMs = 7000): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'JOBORA-AI/1.0 (+https://zendaforge.com)' },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function extractCountryFromLocation(loc: string): string {
  const lower = loc.toLowerCase();
  const map: Array<[RegExp, string]> = [
    [/united kingdom|\buk\b|london|manchester/, 'United Kingdom'],
    [/united states|\busa?\b|new york|san francisco|austin|seattle/, 'United States'],
    [/canada|toronto|vancouver|montreal/, 'Canada'],
    [/germany|berlin|munich|hamburg|frankfurt/, 'Germany'],
    [/netherlands|amsterdam|rotterdam/, 'Netherlands'],
    [/australia|sydney|melbourne/, 'Australia'],
    [/new zealand|auckland/, 'New Zealand'],
    [/ireland|dublin/, 'Ireland'],
    [/japan|tokyo/, 'Japan'],
    [/uae|dubai|abu dhabi|united arab emirates/, 'United Arab Emirates'],
    [/nigeria|lagos|abuja/, 'Nigeria'],
    [/worldwide|anywhere|global/, 'Global Remote'],
  ];
  for (const [rx, label] of map) {
    if (rx.test(lower)) return label;
  }
  return loc.trim().slice(0, 80) || 'Global Remote';
}

export async function POST(req: NextRequest) {
  const auth = await verifyBearerAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = await req.json();
    const parsed = DiscoverSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid discovery parameters.' }, { status: 400 });
    }

    const { keywords, excludedEmployers, sources, greenhouseBoards, leverBoards } = parsed.data;
    const kwLower = keywords.map((k) => k.toLowerCase().trim()).filter(Boolean);
    const excludedLower = new Set(excludedEmployers.map((e) => e.toLowerCase().trim()));
    const primaryKw = encodeURIComponent(keywords[0] || 'software');

    const sourceLogs: Array<{ source: string; status: string; fetched: number }> = [];
    const candidates: RawDiscoveredJob[] = [];

    const tasks: Array<Promise<void>> = [];

    if (sources.includes('RemoteOK')) {
      tasks.push(
        (async () => {
          const data = await fetchJsonSafe('https://remoteok.com/api');
          if (!Array.isArray(data)) {
            sourceLogs.push({ source: 'RemoteOK', status: 'unavailable', fetched: 0 });
            return;
          }
          let count = 0;
          for (const item of data.slice(1, 80)) {
            if (!item || typeof item !== 'object') continue;
            const rec = item as Record<string, unknown>;
            const title = sanitizeUntrustedText(String(rec.position || ''), 220);
            const company = sanitizeUntrustedText(String(rec.company || ''), 180);
            const desc = sanitizeUntrustedText(String(rec.description || ''), 12000);
            const url = String(rec.url || '');
            if (!title || !company || !isSafeExternalHttpUrl(url)) continue;
            const tags = Array.isArray(rec.tags) ? rec.tags.map(String).slice(0, 20) : [];
            const blob = `${title} ${desc} ${tags.join(' ')}`.toLowerCase();
            if (!kwLower.some((k) => blob.includes(k))) continue;

            const location = sanitizeUntrustedText(String(rec.location || 'Worldwide Remote'), 160);
            const salaryMin = rec.salary_min ? Number(rec.salary_min) : 0;
            const salaryMax = rec.salary_max ? Number(rec.salary_max) : 0;
            const salaryText =
              salaryMin || salaryMax ? `$${salaryMin || '?'} - $${salaryMax || '?'}` : 'Not specified';

            candidates.push({
              fingerprint: createJobFingerprint(company, title, url),
              title,
              company,
              location,
              country: extractCountryFromLocation(location),
              remoteScope: classifyRemoteScope(location, desc),
              employmentType: 'Full-time',
              salaryText,
              source: 'RemoteOK',
              applicationUrl: url,
              description: desc,
              requiredSkills: tags,
              sponsorshipStatus: classifySponsorship(`${location} ${desc}`),
              riskFlag: detectJobRisk({ title, company, description: desc, applicationUrl: url }),
              discoveredAt: new Date().toISOString(),
            });
            count++;
          }
          sourceLogs.push({ source: 'RemoteOK', status: 'ok', fetched: count });
        })()
      );
    }

    if (sources.includes('Remotive')) {
      tasks.push(
        (async () => {
          const data = (await fetchJsonSafe(`https://remotive.com/api/remote-jobs?search=${primaryKw}&limit=30`)) as
            | { jobs?: Array<Record<string, unknown>> }
            | null;
          if (!data || !Array.isArray(data.jobs)) {
            sourceLogs.push({ source: 'Remotive', status: 'unavailable', fetched: 0 });
            return;
          }
          let count = 0;
          for (const rec of data.jobs) {
            const title = sanitizeUntrustedText(String(rec.title || ''), 220);
            const company = sanitizeUntrustedText(String(rec.company_name || ''), 180);
            const desc = sanitizeUntrustedText(String(rec.description || ''), 12000);
            const url = String(rec.url || '');
            if (!title || !company || !isSafeExternalHttpUrl(url)) continue;
            const location = sanitizeUntrustedText(String(rec.candidate_required_location || 'Remote'), 160);
            const tags = Array.isArray(rec.tags) ? rec.tags.map(String).slice(0, 20) : [];

            candidates.push({
              fingerprint: createJobFingerprint(company, title, url),
              title,
              company,
              location,
              country: extractCountryFromLocation(location),
              remoteScope: classifyRemoteScope(location, desc),
              employmentType: sanitizeUntrustedText(String(rec.job_type || 'Full-time'), 60),
              salaryText: sanitizeUntrustedText(String(rec.salary || 'Not specified'), 120) || 'Not specified',
              source: 'Remotive',
              applicationUrl: url,
              description: desc,
              requiredSkills: tags,
              sponsorshipStatus: classifySponsorship(`${location} ${desc}`),
              riskFlag: detectJobRisk({ title, company, description: desc, applicationUrl: url }),
              discoveredAt: new Date().toISOString(),
            });
            count++;
          }
          sourceLogs.push({ source: 'Remotive', status: 'ok', fetched: count });
        })()
      );
    }

    if (sources.includes('Arbeitnow')) {
      tasks.push(
        (async () => {
          const data = (await fetchJsonSafe('https://www.arbeitnow.com/api/job-board-api')) as
            | { data?: Array<Record<string, unknown>> }
            | null;
          if (!data || !Array.isArray(data.data)) {
            sourceLogs.push({ source: 'Arbeitnow', status: 'unavailable', fetched: 0 });
            return;
          }
          let count = 0;
          for (const rec of data.data.slice(0, 60)) {
            const title = sanitizeUntrustedText(String(rec.title || ''), 220);
            const company = sanitizeUntrustedText(String(rec.company_name || ''), 180);
            const desc = sanitizeUntrustedText(String(rec.description || ''), 12000);
            const url = String(rec.url || '');
            if (!title || !company || !isSafeExternalHttpUrl(url)) continue;
            const tags = Array.isArray(rec.tags) ? rec.tags.map(String).slice(0, 20) : [];
            const blob = `${title} ${desc} ${tags.join(' ')}`.toLowerCase();
            if (!kwLower.some((k) => blob.includes(k))) continue;

            const location = sanitizeUntrustedText(String(rec.location || (rec.remote ? 'Remote' : 'Europe')), 160);
            candidates.push({
              fingerprint: createJobFingerprint(company, title, url),
              title,
              company,
              location,
              country: extractCountryFromLocation(location),
              remoteScope: rec.remote ? classifyRemoteScope('remote', desc) : classifyRemoteScope(location, desc),
              employmentType: 'Full-time',
              salaryText: 'Not specified',
              source: 'Arbeitnow',
              applicationUrl: url,
              description: desc,
              requiredSkills: tags,
              sponsorshipStatus: classifySponsorship(`${location} ${desc}`),
              riskFlag: detectJobRisk({ title, company, description: desc, applicationUrl: url }),
              discoveredAt: new Date().toISOString(),
            });
            count++;
          }
          sourceLogs.push({ source: 'Arbeitnow', status: 'ok', fetched: count });
        })()
      );
    }

    if (sources.includes('Jobicy')) {
      tasks.push(
        (async () => {
          const data = (await fetchJsonSafe(`https://jobicy.com/api/v2/remote-jobs?count=25&tag=${primaryKw}`)) as
            | { jobs?: Array<Record<string, unknown>> }
            | null;
          if (!data || !Array.isArray(data.jobs)) {
            sourceLogs.push({ source: 'Jobicy', status: 'unavailable', fetched: 0 });
            return;
          }
          let count = 0;
          for (const rec of data.jobs) {
            const title = sanitizeUntrustedText(String(rec.jobTitle || ''), 220);
            const company = sanitizeUntrustedText(String(rec.companyName || ''), 180);
            const desc = sanitizeUntrustedText(String(rec.jobDescription || rec.jobExcerpt || ''), 12000);
            const url = String(rec.url || '');
            if (!title || !company || !isSafeExternalHttpUrl(url)) continue;
            const location = sanitizeUntrustedText(String(rec.jobGeo || 'Anywhere'), 160);
            candidates.push({
              fingerprint: createJobFingerprint(company, title, url),
              title,
              company,
              location,
              country: extractCountryFromLocation(location),
              remoteScope: classifyRemoteScope(location, desc),
              employmentType: sanitizeUntrustedText(String(rec.jobType || 'Full-time'), 60),
              salaryText:
                rec.annualSalaryMin || rec.annualSalaryMax
                  ? `${rec.salaryCurrency || 'USD'} ${rec.annualSalaryMin || '?'} - ${rec.annualSalaryMax || '?'}`
                  : 'Not specified',
              source: 'Jobicy',
              applicationUrl: url,
              description: desc,
              requiredSkills: Array.isArray(rec.jobIndustry) ? rec.jobIndustry.map(String).slice(0, 10) : [],
              sponsorshipStatus: classifySponsorship(`${location} ${desc}`),
              riskFlag: detectJobRisk({ title, company, description: desc, applicationUrl: url }),
              discoveredAt: new Date().toISOString(),
            });
            count++;
          }
          sourceLogs.push({ source: 'Jobicy', status: 'ok', fetched: count });
        })()
      );
    }

    for (const board of greenhouseBoards) {
      const slug = board.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
      if (!slug) continue;
      tasks.push(
        (async () => {
          const data = (await fetchJsonSafe(
            `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`
          )) as { jobs?: Array<Record<string, unknown>> } | null;
          if (!data || !Array.isArray(data.jobs)) {
            sourceLogs.push({ source: `Greenhouse:${slug}`, status: 'unavailable', fetched: 0 });
            return;
          }
          let count = 0;
          for (const rec of data.jobs.slice(0, 40)) {
            const title = sanitizeUntrustedText(String(rec.title || ''), 220);
            const url = String(rec.absolute_url || '');
            const desc = sanitizeUntrustedText(String(rec.content || ''), 12000);
            if (!title || !isSafeExternalHttpUrl(url)) continue;
            const locObj = rec.location as { name?: string } | undefined;
            const location = sanitizeUntrustedText(String(locObj?.name || 'Company Location'), 160);
            const blob = `${title} ${desc}`.toLowerCase();
            if (!kwLower.some((k) => blob.includes(k))) continue;

            candidates.push({
              fingerprint: createJobFingerprint(slug, title, url),
              title,
              company: slug.charAt(0).toUpperCase() + slug.slice(1),
              location,
              country: extractCountryFromLocation(location),
              remoteScope: classifyRemoteScope(location, desc),
              employmentType: 'Full-time',
              salaryText: 'Not specified',
              source: 'Greenhouse',
              applicationUrl: url,
              description: desc,
              requiredSkills: [],
              sponsorshipStatus: classifySponsorship(`${location} ${desc}`),
              riskFlag: detectJobRisk({ title, company: slug, description: desc, applicationUrl: url }),
              discoveredAt: new Date().toISOString(),
            });
            count++;
          }
          sourceLogs.push({ source: `Greenhouse:${slug}`, status: 'ok', fetched: count });
        })()
      );
    }

    for (const board of leverBoards) {
      const slug = board.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
      if (!slug) continue;
      tasks.push(
        (async () => {
          const data = await fetchJsonSafe(`https://api.lever.co/v0/postings/${slug}?mode=json`);
          if (!Array.isArray(data)) {
            sourceLogs.push({ source: `Lever:${slug}`, status: 'unavailable', fetched: 0 });
            return;
          }
          let count = 0;
          for (const item of data.slice(0, 40)) {
            if (!item || typeof item !== 'object') continue;
            const rec = item as Record<string, unknown>;
            const title = sanitizeUntrustedText(String(rec.text || ''), 220);
            const url = String(rec.hostedUrl || '');
            const desc = sanitizeUntrustedText(String(rec.descriptionPlain || rec.description || ''), 12000);
            if (!title || !isSafeExternalHttpUrl(url)) continue;
            const cats = rec.categories as { location?: string; commitment?: string } | undefined;
            const location = sanitizeUntrustedText(String(cats?.location || 'Remote'), 160);
            const blob = `${title} ${desc}`.toLowerCase();
            if (!kwLower.some((k) => blob.includes(k))) continue;

            candidates.push({
              fingerprint: createJobFingerprint(slug, title, url),
              title,
              company: slug.charAt(0).toUpperCase() + slug.slice(1),
              location,
              country: extractCountryFromLocation(location),
              remoteScope: classifyRemoteScope(location, desc),
              employmentType: sanitizeUntrustedText(String(cats?.commitment || 'Full-time'), 60),
              salaryText: 'Not specified',
              source: 'Lever',
              applicationUrl: url,
              description: desc,
              requiredSkills: [],
              sponsorshipStatus: classifySponsorship(`${location} ${desc}`),
              riskFlag: detectJobRisk({ title, company: slug, description: desc, applicationUrl: url }),
              discoveredAt: new Date().toISOString(),
            });
            count++;
          }
          sourceLogs.push({ source: `Lever:${slug}`, status: 'ok', fetched: count });
        })()
      );
    }

    await Promise.all(tasks);

    // Deduplicate and filter excluded employers
    const seen = new Set<string>();
    const deduped: RawDiscoveredJob[] = [];
    for (const job of candidates) {
      if (excludedLower.has(job.company.toLowerCase())) continue;
      if (seen.has(job.fingerprint)) continue;
      seen.add(job.fingerprint);
      deduped.push(job);
      if (deduped.length >= 40) break;
    }

    return NextResponse.json({
      jobs: deduped,
      sourceLogs,
      totalFound: deduped.length,
    });
  } catch (err) {
    console.error('Job discovery error:', err);
    return NextResponse.json({ error: 'Job discovery failed.' }, { status: 500 });
  }
}
