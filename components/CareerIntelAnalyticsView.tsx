'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Pause,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { getFirebaseIdToken } from '@/lib/firebase-client';
import {
  deleteSubcollectionDoc,
  saveCareerTrack,
  upsertKnowledgeItem,
  writeAuditLog,
} from '@/lib/firestore-service';
import type {
  CareerTrack,
  DiscoveredJob,
  EmailRecord,
  InterviewRecord,
  JobApplication,
  KnowledgeItem,
  KnowledgeItemType,
  MasterCv,
  UserProfile,
} from '@/lib/types';

interface CareerIntelAnalyticsViewProps {
  activeSection: 'intelligence' | 'analytics';
  profile: UserProfile;
  knowledge: KnowledgeItem[];
  tracks: CareerTrack[];
  masterCvs: MasterCv[];
  jobs: DiscoveredJob[];
  applications: JobApplication[];
  interviews: InterviewRecord[];
  emails: EmailRecord[];
}

interface GapReport {
  topMissingSkills: Array<{ skill: string; priority: string; reason: string }>;
  recommendedCertifications: Array<{ name: string; provider: string; relevance: string }>;
  portfolioProjectIdeas: Array<{ title: string; outcome: string; skillsCovered: string[] }>;
}

function toTimestampMs(val: unknown): number {
  if (!val) return Date.now();
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? Date.now() : parsed;
  }
  if (typeof val === 'object' && val !== null && 'seconds' in val) {
    return Number((val as { seconds: number }).seconds) * 1000;
  }
  return Date.now();
}

export function CareerIntelAnalyticsView({
  activeSection,
  profile,
  knowledge,
  tracks,
  masterCvs,
  jobs,
  applications,
  interviews,
  emails,
}: CareerIntelAnalyticsViewProps) {
  // Career Intelligence tabs
  const [intelTab, setIntelTab] = useState<'knowledge' | 'tracks' | 'gaps'>('knowledge');

  // Knowledge form
  const [kType, setKType] = useState<KnowledgeItemType>('experience');
  const [kTitle, setKTitle] = useState('');
  const [kOrg, setKOrg] = useState('');
  const [kPeriod, setKPeriod] = useState('');
  const [kDesc, setKDesc] = useState('');

  // Track form
  const [trackName, setTrackName] = useState('');
  const [trackTitles, setTrackTitles] = useState('');
  const [trackCountries, setTrackCountries] = useState('United Kingdom, Germany, Remote');
  const [trackRemote, setTrackRemote] = useState<'remote_global' | 'remote_local' | 'hybrid' | 'onsite' | 'any'>('remote_global');
  const [trackVisa, setTrackVisa] = useState<'required' | 'preferred' | 'not_needed'>('preferred');
  const [trackDailyCap, setTrackDailyCap] = useState(5);

  // Gap advisor
  const [gapReport, setGapReport] = useState<GapReport | null>(null);
  const [analyzingGaps, setAnalyzingGaps] = useState(false);

  // Analytics date filter
  const [dateRange, setDateRange] = useState<'7d' | '30d' | '90d' | '12m' | 'all'>('30d');
  const [error, setError] = useState<string | null>(null);

  const handleAddKnowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kTitle.trim()) return;
    setError(null);
    await upsertKnowledgeItem(profile.uid, {
      itemType: kType,
      title: kTitle.trim(),
      organization: kOrg.trim(),
      period: kPeriod.trim(),
      description: kDesc.trim(),
      verificationStatus: 'user_confirmed',
      source: 'knowledge_editor',
    });
    await writeAuditLog(profile.uid, 'knowledge_added', profile.email, `Added ${kType}: ${kTitle.trim()}`);
    setKTitle('');
    setKOrg('');
    setKPeriod('');
    setKDesc('');
  };

  const handleCreateTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackName.trim() || !trackTitles.trim()) return;
    setError(null);
    await saveCareerTrack(profile.uid, {
      name: trackName.trim(),
      desiredTitles: trackTitles.split(',').map((s) => s.trim()).filter(Boolean),
      requiredSkills: knowledge.filter((k) => k.itemType === 'skill').map((k) => k.title).slice(0, 20),
      preferredCountries: trackCountries.split(',').map((s) => s.trim()).filter(Boolean),
      excludedEmployers: [],
      remotePreference: trackRemote,
      employmentTypes: ['Full-time'],
      visaSponsorshipPreference: trackVisa,
      maxDailyApplications: trackDailyCap,
      isPaused: false,
    });
    await writeAuditLog(profile.uid, 'track_created', profile.email, `Created track ${trackName.trim()}`);
    setTrackName('');
    setTrackTitles('');
  };

  const handleAnalyzeGaps = async () => {
    setError(null);
    setAnalyzingGaps(true);
    try {
      const idToken = await getFirebaseIdToken();
      if (!idToken) throw new Error('Authentication expired.');

      const verifiedSkills = knowledge
        .filter((k) => k.itemType === 'skill' || k.itemType === 'certification')
        .map((k) => k.title);
      const targetJobTitles = tracks.flatMap((t) => t.desiredTitles).slice(0, 15);
      const missingSkillsObserved = Array.from(
        new Set(jobs.flatMap((j) => j.missingSkills || []))
      ).slice(0, 40);

      const res = await fetch('/api/career/gaps', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          verifiedSkills,
          targetJobTitles,
          missingSkillsObserved,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gap analysis failed.');
      setGapReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze career gaps.');
    } finally {
      setAnalyzingGaps(false);
    }
  };

  const [nowMs] = useState(() => Date.now());

  const analytics = useMemo(() => {
    const cutoffDays =
      dateRange === '7d' ? 7 : dateRange === '30d' ? 30 : dateRange === '90d' ? 90 : dateRange === '12m' ? 365 : 99999;
    const cutoffMs = nowMs - cutoffDays * 86400000;

    const filteredJobs = jobs.filter((j) => toTimestampMs(j.createdAt || j.discoveredAt) >= cutoffMs);
    const filteredApps = applications.filter((a) => toTimestampMs(a.createdAt || a.appliedAt) >= cutoffMs);
    const filteredInterviews = interviews.filter((i) => toTimestampMs(i.createdAt || i.scheduledAt) >= cutoffMs);

    const submitted = filteredApps.filter(
      (a) =>
        a.submissionStatus === 'verified_submitted' ||
        ['Submitted', 'Acknowledged', 'Under Review', 'Interview Invited', 'Assessment', 'Second Interview', 'Final Interview', 'Offer Received'].includes(a.stage)
    );
    const offers = filteredApps.filter((a) => a.stage === 'Offer Received');
    const rejections = filteredApps.filter((a) => a.stage === 'Rejected');
    const avgMatch =
      filteredJobs.length > 0
        ? Math.round(filteredJobs.reduce((acc, j) => acc + j.matchScore, 0) / filteredJobs.length)
        : 0;

    const bySource: Record<string, number> = {};
    for (const j of filteredJobs) {
      bySource[j.source] = (bySource[j.source] || 0) + 1;
    }

    const byCountry: Record<string, number> = {};
    for (const j of filteredJobs) {
      const c = j.country || 'Remote';
      byCountry[c] = (byCountry[c] || 0) + 1;
    }

    const byStage: Record<string, number> = {};
    for (const a of filteredApps) {
      byStage[a.stage] = (byStage[a.stage] || 0) + 1;
    }

    return {
      jobsCount: filteredJobs.length,
      appsCount: filteredApps.length,
      submittedCount: submitted.length,
      interviewsCount: filteredInterviews.length,
      offersCount: offers.length,
      rejectionsCount: rejections.length,
      avgMatch,
      responseRate:
        submitted.length > 0
          ? Math.round(
              (filteredApps.filter((a) => !['Discovered', 'Evaluating', 'Qualified', 'Preparing Application', 'Ready for Submission', 'Submitted'].includes(a.stage)).length /
                submitted.length) *
                100
            )
          : 0,
      bySource: Object.entries(bySource).sort((a, b) => b[1] - a[1]),
      byCountry: Object.entries(byCountry).sort((a, b) => b[1] - a[1]),
      byStage: Object.entries(byStage).sort((a, b) => b[1] - a[1]),
    };
  }, [dateRange, jobs, applications, interviews, nowMs]);

  if (activeSection === 'analytics') {
    return (
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Career Analytics
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              Live funnel metrics computed strictly from your verified Firestore applications, discoveries, and interview logs.
            </p>
          </div>

          <select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value as typeof dateRange)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
          >
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="90d">Last 90 Days</option>
            <option value="12m">Last 12 Months</option>
            <option value="all">All Time</option>
          </select>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500">Discovered Vacancies</div>
            <div className="font-mono text-2xl font-semibold text-slate-900 dark:text-white mt-2 tabular-nums">
              {analytics.jobsCount}
            </div>
          </div>
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500">Verified Submissions</div>
            <div className="font-mono text-2xl font-semibold text-slate-900 dark:text-white mt-2 tabular-nums">
              {analytics.submittedCount}
            </div>
          </div>
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500">Response Rate</div>
            <div className="font-mono text-2xl font-semibold text-slate-900 dark:text-white mt-2 tabular-nums">
              {analytics.responseRate}%
            </div>
          </div>
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500">Avg Compatibility Score</div>
            <div className="font-mono text-2xl font-semibold text-slate-900 dark:text-white mt-2 tabular-nums">
              {analytics.avgMatch}%
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <section className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
              Pipeline Breakdown
            </h2>
            {analytics.byStage.length === 0 ? (
              <p className="text-xs text-slate-500">No applications recorded in this period.</p>
            ) : (
              <div className="space-y-3">
                {analytics.byStage.map(([stage, count]) => (
                  <div key={stage} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-700 dark:text-slate-300">{stage}</span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-white">{count}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-blue-600 rounded-full"
                        style={{ width: `${Math.min(100, (count / Math.max(1, analytics.appsCount)) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
              Jobs by Live Source
            </h2>
            {analytics.bySource.length === 0 ? (
              <p className="text-xs text-slate-500">No discovered jobs in this period.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {analytics.bySource.map(([source, count]) => (
                  <div key={source} className="py-2.5 flex justify-between">
                    <span className="text-slate-700 dark:text-slate-300">{source}</span>
                    <span className="font-mono tabular-nums font-medium">{count}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
              Geographic &amp; Outcome Summary
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              <div className="py-2 flex justify-between">
                <span className="text-slate-600 dark:text-slate-300">Interviews Recorded</span>
                <span className="font-mono tabular-nums">{analytics.interviewsCount}</span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-slate-600 dark:text-slate-300">Offers Received</span>
                <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                  {analytics.offersCount}
                </span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-slate-600 dark:text-slate-300">Rejections Recorded</span>
                <span className="font-mono tabular-nums">{analytics.rejectionsCount}</span>
              </div>
              <div className="py-2 flex justify-between">
                <span className="text-slate-600 dark:text-slate-300">Recruitment Emails Synced</span>
                <span className="font-mono tabular-nums">{emails.length}</span>
              </div>
              {analytics.byCountry.slice(0, 4).map(([country, count]) => (
                <div key={country} className="py-2 flex justify-between">
                  <span className="text-slate-500">Market: {country}</span>
                  <span className="font-mono tabular-nums">{count}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Career Intelligence &amp; Knowledge Base
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Verify career facts, manage multi-role Career Tracks, inspect Master CVs, and identify skill gaps.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setIntelTab('knowledge')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium ${
              intelTab === 'knowledge'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Knowledge Base ({knowledge.length})
          </button>
          <button
            type="button"
            onClick={() => setIntelTab('tracks')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium ${
              intelTab === 'tracks'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Career Tracks ({tracks.length})
          </button>
          <button
            type="button"
            onClick={() => setIntelTab('gaps')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium ${
              intelTab === 'gaps'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Skill Gap Advisor
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {intelTab === 'knowledge' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAddKnowledge}
            className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3 self-start"
          >
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Add Verified Record
            </h2>
            <select
              value={kType}
              onChange={(e) => setKType(e.target.value as KnowledgeItemType)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="experience">Experience</option>
              <option value="education">Education</option>
              <option value="skill">Skill</option>
              <option value="certification">Certification</option>
              <option value="project">Project</option>
              <option value="achievement">Achievement</option>
              <option value="language">Language</option>
              <option value="reference">Reference</option>
            </select>
            <input
              value={kTitle}
              onChange={(e) => setKTitle(e.target.value)}
              placeholder="Title / Skill / Degree"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <input
              value={kOrg}
              onChange={(e) => setKOrg(e.target.value)}
              placeholder="Organization / Issuer"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <input
              value={kPeriod}
              onChange={(e) => setKPeriod(e.target.value)}
              placeholder="Period (e.g. 2021 - 2025)"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <textarea
              rows={3}
              value={kDesc}
              onChange={(e) => setKDesc(e.target.value)}
              placeholder="Measurable achievements & facts"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
            >
              <Plus className="w-3.5 h-3.5" /> Save Verified Fact
            </button>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                Master CVs Uploaded ({masterCvs.length})
              </div>
              {masterCvs.map((cv) => (
                <div key={cv.id} className="text-xs text-slate-500 py-1 truncate">
                  {cv.fileName} · {cv.extractionStatus}
                </div>
              ))}
            </div>
          </form>

          <section className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
              Verified Career Knowledge Repository
            </h2>
            {knowledge.length === 0 ? (
              <p className="text-xs text-slate-500">
                No career records stored yet. Add verified experience, education, or skills on the left.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {knowledge.map((item) => (
                  <div key={item.id} className="py-3.5 flex items-start justify-between gap-4">
                    <div>
                      <div className="text-sm font-medium text-slate-900 dark:text-white">
                        {item.title}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        <span className="capitalize">{item.itemType}</span>
                        {item.organization ? ` · ${item.organization}` : ''}
                        {item.period ? ` · ${item.period}` : ''} · {item.verificationStatus}
                      </div>
                      {item.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                          {item.description}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {item.verificationStatus !== 'verified' && (
                        <button
                          type="button"
                          onClick={() =>
                            upsertKnowledgeItem(profile.uid, {
                              ...item,
                              verificationStatus: 'verified',
                            })
                          }
                          title="Mark Verified"
                          className="p-1 text-emerald-600 hover:opacity-80"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => deleteSubcollectionDoc(profile.uid, 'knowledge', item.id)}
                        title="Delete record"
                        className="p-1 text-slate-400 hover:text-red-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {intelTab === 'tracks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateTrack}
            className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3 self-start"
          >
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Create New Career Track
            </h2>
            <input
              value={trackName}
              onChange={(e) => setTrackName(e.target.value)}
              placeholder="Track Name (e.g. Cloud & Backend Track)"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <input
              value={trackTitles}
              onChange={(e) => setTrackTitles(e.target.value)}
              placeholder="Desired Job Titles (comma-separated)"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <input
              value={trackCountries}
              onChange={(e) => setTrackCountries(e.target.value)}
              placeholder="Target Countries / Remote"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={trackRemote}
                onChange={(e) => setTrackRemote(e.target.value as typeof trackRemote)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="remote_global">Global Remote</option>
                <option value="remote_local">Country Remote</option>
                <option value="hybrid">Hybrid</option>
                <option value="onsite">Onsite</option>
                <option value="any">Any Mode</option>
              </select>
              <select
                value={trackVisa}
                onChange={(e) => setTrackVisa(e.target.value as typeof trackVisa)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="preferred">Visa Preferred</option>
                <option value="required">Visa Required</option>
                <option value="not_needed">No Sponsorship Needed</option>
              </select>
            </div>
            <label className="block">
              <span className="text-xs text-slate-500">Max Daily Applications</span>
              <input
                type="number"
                min={1}
                max={50}
                value={trackDailyCap}
                onChange={(e) => setTrackDailyCap(Number(e.target.value) || 5)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums"
              />
            </label>
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
            >
              Create Career Track
            </button>
          </form>

          <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Active &amp; Paused Tracks
            </h2>
            {tracks.length === 0 ? (
              <p className="text-xs text-slate-500">No career tracks configured yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {tracks.map((track) => (
                  <div key={track.id} className="py-4 flex items-start justify-between gap-4">
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        {track.name} ·{' '}
                        <span className={track.isPaused ? 'text-amber-600' : 'text-emerald-600'}>
                          {track.isPaused ? 'Paused' : 'Active'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        Titles: {track.desiredTitles.join(', ')}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Markets: {track.preferredCountries.join(', ')} · Visa: {track.visaSponsorshipPreference} · Cap:{' '}
                        <span className="font-mono tabular-nums">{track.maxDailyApplications ?? 5}/day</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          saveCareerTrack(profile.uid, {
                            ...track,
                            isPaused: !track.isPaused,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
                      >
                        {track.isPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                        {track.isPaused ? 'Resume' : 'Pause'}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteSubcollectionDoc(profile.uid, 'tracks', track.id)}
                        className="p-1.5 text-slate-400 hover:text-red-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {intelTab === 'gaps' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Skill Gap &amp; Upskilling Advisor
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Compares your verified Knowledge Base against missing skills observed across discovered vacancies.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAnalyzeGaps}
              disabled={analyzingGaps}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-60"
            >
              {analyzingGaps ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              Run Skill Gap Analysis
            </button>
          </div>

          {gapReport ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Missing Skills Observed
                </h3>
                {gapReport.topMissingSkills.map((s, i) => (
                  <div key={i} className="pb-3 border-b border-slate-100 dark:border-slate-800 text-xs">
                    <div className="font-medium text-slate-900 dark:text-white">
                      {s.skill} · <span className="capitalize text-amber-600">{s.priority}</span>
                    </div>
                    <p className="text-slate-500 mt-1">{s.reason}</p>
                  </div>
                ))}
              </div>

              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Recommended Certifications
                </h3>
                {gapReport.recommendedCertifications.map((c, i) => (
                  <div key={i} className="pb-3 border-b border-slate-100 dark:border-slate-800 text-xs">
                    <div className="font-medium text-slate-900 dark:text-white">{c.name}</div>
                    <div className="text-blue-600 dark:text-blue-400">{c.provider}</div>
                    <p className="text-slate-500 mt-1">{c.relevance}</p>
                  </div>
                ))}
              </div>

              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Portfolio Project Ideas
                </h3>
                {gapReport.portfolioProjectIdeas.map((p, i) => (
                  <div key={i} className="pb-3 border-b border-slate-100 dark:border-slate-800 text-xs">
                    <div className="font-medium text-slate-900 dark:text-white">{p.title}</div>
                    <p className="text-slate-500 mt-1">{p.outcome}</p>
                    <div className="text-slate-400 mt-1">{p.skillsCovered.join(', ')}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Click &ldquo;Run Skill Gap Analysis&rdquo; to generate practical certification and portfolio recommendations tailored to your target tracks.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
