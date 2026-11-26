'use client';

import React, { useMemo, useState } from 'react';
import {
  Search,
  Globe2,
  ExternalLink,
  SlidersHorizontal,
  Sparkles,
  PlusCircle,
  FileText,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import { getFirebaseIdToken } from '@/lib/firebase-client';
import {
  createAgentTask,
  createNotificationIfNew,
  createOrUpdateApplication,
  updateAgentTaskStatus,
  upsertDiscoveredJob,
  writeAuditLog,
} from '@/lib/firestore-service';
import {
  DEFAULT_MATCH_WEIGHTS,
  type CareerTrack,
  type DiscoveredJob,
  type KnowledgeItem,
  type MatchWeights,
  type UserProfile,
} from '@/lib/types';

interface JobDiscoveryViewProps {
  profile: UserProfile;
  tracks: CareerTrack[];
  knowledge: KnowledgeItem[];
  jobs: DiscoveredJob[];
  onTailorForJob: (job: DiscoveredJob) => void;
}

export function JobDiscoveryView({
  profile,
  tracks,
  knowledge,
  jobs,
  onTailorForJob,
}: JobDiscoveryViewProps) {
  const [keywordsInput, setKeywordsInput] = useState(
    tracks[0]?.desiredTitles?.join(', ') || 'Software Engineer, Full Stack'
  );
  const [greenhouseBoards, setGreenhouseBoards] = useState('');
  const [leverBoards, setLeverBoards] = useState('');
  const [discovering, setDiscovering] = useState(false);
  const [evaluatingId, setEvaluatingId] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<
    'all' | 'high_match' | 'international' | 'visa' | 'risk_check'
  >('all');
  const [countryFilter, setCountryFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedJob, setSelectedJob] = useState<DiscoveredJob | null>(null);
  const [showWeights, setShowWeights] = useState(false);
  const [weights, setWeights] = useState<MatchWeights>(DEFAULT_MATCH_WEIGHTS);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleDiscover = async () => {
    const keywords = keywordsInput
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    if (keywords.length === 0) return;

    setDiscovering(true);
    setStatusMessage(null);
    let taskId = '';
    try {
      taskId = await createAgentTask(profile.uid, {
        taskType: 'discover_jobs',
        status: 'running',
        targetTitle: keywords.join(', '),
        summary: 'Querying RemoteOK, Remotive, Arbeitnow, Jobicy, and ATS feeds',
      });

      const token = await getFirebaseIdToken();
      if (!token) throw new Error('Authentication required.');

      const res = await fetch('/api/jobs/discover', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          keywords,
          countries: tracks.flatMap((t) => t.preferredCountries),
          excludedEmployers: tracks.flatMap((t) => t.excludedEmployers || []),
          greenhouseBoards: greenhouseBoards
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          leverBoards: leverBoards
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Discovery failed.');

      const discovered = data.jobs || [];
      for (const job of discovered) {
        await upsertDiscoveredJob(profile.uid, {
          ...job,
          matchScore: 0,
          matchCategory: 'Pending',
          matchExplanation: 'Awaiting AI compatibility evaluation',
          matchingSkills: [],
          missingSkills: [],
        });
      }

      await updateAgentTaskStatus(
        profile.uid,
        taskId,
        'completed',
        `Discovered ${discovered.length} deduplicated vacancies across live sources.`
      );
      await writeAuditLog(
        profile.uid,
        'jobs_discovered',
        profile.email,
        `Discovered ${discovered.length} jobs for keywords: ${keywords.join(', ')}`
      );
      setStatusMessage(
        `Discovered ${discovered.length} deduplicated live jobs. Click "Evaluate Match" on any vacancy to score compatibility.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Discovery failed.';
      setStatusMessage(msg);
      if (taskId) {
        await updateAgentTaskStatus(profile.uid, taskId, 'failed', 'Discovery error', msg);
      }
    } finally {
      setDiscovering(false);
    }
  };

  const handleEvaluateMatch = async (job: DiscoveredJob) => {
    setEvaluatingId(job.id);
    setStatusMessage(null);
    try {
      const token = await getFirebaseIdToken();
      if (!token) throw new Error('Authentication required.');

      const res = await fetch('/api/jobs/match', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          job: {
            id: job.id,
            title: job.title,
            company: job.company,
            location: job.location || '',
            description: job.description || job.title,
            sponsorshipStatus: job.sponsorshipStatus,
          },
          knowledgeItems: knowledge.map((k) => ({
            itemType: k.itemType,
            title: k.title,
            organization: k.organization,
            period: k.period,
            description: k.description,
            verificationStatus: k.verificationStatus,
          })),
          preferences: tracks[0]
            ? {
                desiredTitles: tracks[0].desiredTitles,
                preferredCountries: tracks[0].preferredCountries,
                visaSponsorshipPreference: tracks[0].visaSponsorshipPreference,
              }
            : undefined,
          weights,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Match evaluation failed.');

      const updated: DiscoveredJob = {
        ...job,
        matchScore: data.matchScore,
        matchCategory: data.matchCategory,
        matchExplanation: data.matchExplanation,
        matchingSkills: data.matchingSkills,
        missingSkills: data.missingSkills,
      };
      await upsertDiscoveredJob(profile.uid, updated);
      if (selectedJob?.id === job.id) {
        setSelectedJob(updated);
      }
      if (data.matchScore >= 85) {
        await createNotificationIfNew(profile.uid, {
          eventType: 'excellent_match',
          title: `Excellent Match (${data.matchScore}%): ${job.title}`,
          message: `${job.company} scored ${data.matchScore}% compatibility with your verified profile.`,
          dedupeKey: `match_${job.id}`,
        });
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Match evaluation error.');
    } finally {
      setEvaluatingId(null);
    }
  };

  const handleQueueApplication = async (job: DiscoveredJob) => {
    const mode = profile.agentMode;
    await createOrUpdateApplication(profile.uid, {
      jobId: job.id,
      company: job.company,
      jobTitle: job.title,
      source: job.source,
      applicationUrl: job.applicationUrl,
      country: job.country || 'Remote',
      matchScore: job.matchScore,
      stage: mode === 'manual' ? 'Ready for Submission' : 'Preparing Application',
      modeUsed: mode,
      submissionStatus: mode === 'assisted' ? 'awaiting_approval' : 'not_submitted',
      followUpCount: 0,
      followUpStopped: false,
      notes: `Queued from ${job.source} (${job.matchScore}% match)`,
    });
    await writeAuditLog(
      profile.uid,
      'application_queued',
      profile.email,
      `Added ${job.title} at ${job.company} to Application CRM`
    );
    setStatusMessage(`Added "${job.title}" at ${job.company} to your Application CRM.`);
  };

  const filteredJobs = useMemo(() => {
    return jobs.filter((job) => {
      if (filterMode === 'high_match' && job.matchScore < 70) return false;
      if (filterMode === 'international' && job.remoteScope !== 'international_remote') return false;
      if (
        filterMode === 'visa' &&
        job.sponsorshipStatus !== 'confirmed' &&
        job.sponsorshipStatus !== 'explicitly_stated'
      ) {
        return false;
      }
      if (filterMode === 'risk_check' && job.riskFlag === 'verified_source') return false;
      if (
        countryFilter &&
        !(job.country || job.location || '').toLowerCase().includes(countryFilter.toLowerCase())
      ) {
        return false;
      }
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        if (
          !job.title.toLowerCase().includes(q) &&
          !job.company.toLowerCase().includes(q) &&
          !(job.description || '').toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [jobs, filterMode, countryFilter, searchQuery]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            AI Job Discovery &amp; Visa Intelligence
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Live multi-source vacancy discovery with deduplication, scam risk detection, and weighted eligibility scoring.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowWeights((v) => !v)}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Match Weights
        </button>
      </div>

      {/* Discovery Controls */}
      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Target Job Titles / Keywords
            </label>
            <input
              value={keywordsInput}
              onChange={(e) => setKeywordsInput(e.target.value)}
              placeholder="Software Engineer, Data Analyst, Environmental Health"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="md:col-span-3">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Greenhouse Slugs (Optional)
            </label>
            <input
              value={greenhouseBoards}
              onChange={(e) => setGreenhouseBoards(e.target.value)}
              placeholder="e.g. stripe, gitlab"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="md:col-span-2">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Lever Slugs (Optional)
            </label>
            <input
              value={leverBoards}
              onChange={(e) => setLeverBoards(e.target.value)}
              placeholder="e.g. netflix"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="md:col-span-2 flex items-end">
            <button
              type="button"
              disabled={discovering}
              onClick={handleDiscover}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-60"
            >
              {discovering ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              Run Search
            </button>
          </div>
        </div>

        {showWeights && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 md:grid-cols-6 gap-3">
            {(Object.keys(weights) as Array<keyof MatchWeights>).map((key) => (
              <label key={key} className="block">
                <span className="text-xs text-slate-500 capitalize">{key} (%)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={weights[key]}
                  onChange={(e) =>
                    setWeights((prev) => ({ ...prev, [key]: Number(e.target.value) || 0 }))
                  }
                  className="mt-1 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono tabular-nums"
                />
              </label>
            ))}
          </div>
        )}

        {statusMessage && (
          <div className="text-xs text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-lg px-3 py-2">
            {statusMessage}
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
          {(
            [
              { id: 'all', label: `All (${jobs.length})` },
              { id: 'high_match', label: 'High Match (70%+)' },
              { id: 'international', label: 'Global Remote' },
              { id: 'visa', label: 'Visa Sponsorship' },
              { id: 'risk_check', label: 'Flagged / Incomplete' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                filterMode === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <input
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            placeholder="Filter country (UK, Germany...)"
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
          />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter title or company..."
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
          />
        </div>
      </div>

      {/* Results Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-3">
          {filteredJobs.length === 0 ? (
            <div className="p-10 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
              No matching vacancies in this filter. Run a live search above to pull vacancies from RemoteOK, Remotive, Arbeitnow, Jobicy, Greenhouse, or Lever.
            </div>
          ) : (
            filteredJobs.map((job) => (
              <div
                key={job.id}
                onClick={() => setSelectedJob(job)}
                className={`p-5 rounded-xl bg-white dark:bg-slate-900 border cursor-pointer transition-colors ${
                  selectedJob?.id === job.id
                    ? 'border-blue-600'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white truncate">
                      {job.title}
                    </h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {job.company} · {job.country || job.location} · {job.source} ·{' '}
                      {job.salaryText || 'Salary unspecified'}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-2">
                      <span>
                        Visa:{' '}
                        <strong className="text-slate-700 dark:text-slate-200">
                          {job.sponsorshipStatus.replace(/_/g, ' ')}
                        </strong>
                      </span>
                      <span>·</span>
                      <span>
                        Scope: {job.remoteScope?.replace(/_/g, ' ') || 'remote'}
                      </span>
                      {job.riskFlag !== 'verified_source' && (
                        <>
                          <span>·</span>
                          <span className="text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" /> {job.riskFlag.replace(/_/g, ' ')}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-lg font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                      {job.matchCategory === 'Pending' ? '—' : `${job.matchScore}%`}
                    </div>
                    <div className="text-xs text-slate-500">{job.matchCategory}</div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={evaluatingId === job.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleEvaluateMatch(job);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {evaluatingId === job.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                    )}
                    Evaluate Match
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onTailorForJob(job);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Tailor CV
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleQueueApplication(job);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    Queue Application
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Selected Job Detail Panel */}
        <div className="lg:col-span-5">
          {selectedJob ? (
            <div className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 sticky top-20 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    {selectedJob.title}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {selectedJob.company} · {selectedJob.location} · {selectedJob.source}
                  </p>
                </div>
                <a
                  href={selectedJob.applicationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                >
                  Source <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500">Compatibility Score</span>
                  <span className="font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                    {selectedJob.matchScore}% ({selectedJob.matchCategory})
                  </span>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {selectedJob.matchExplanation || 'Click "Evaluate Match" to compute weighted eligibility breakdown.'}
                </p>
                {selectedJob.matchingSkills && selectedJob.matchingSkills.length > 0 && (
                  <div className="text-xs text-emerald-700 dark:text-emerald-400">
                    Matched: {selectedJob.matchingSkills.join(', ')}
                  </div>
                )}
                {selectedJob.missingSkills && selectedJob.missingSkills.length > 0 && (
                  <div className="text-xs text-amber-700 dark:text-amber-400">
                    Gaps: {selectedJob.missingSkills.join(', ')}
                  </div>
                )}
              </div>

              <div className="text-xs text-slate-500 flex items-center gap-2">
                <Globe2 className="w-4 h-4 shrink-0" />
                <span>
                  Visa sponsorship classification:{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {selectedJob.sponsorshipStatus.replace(/_/g, ' ')}
                  </strong>
                </span>
              </div>

              <div className="max-h-72 overflow-y-auto text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap border-t border-slate-100 dark:border-slate-800 pt-3">
                {selectedJob.description || 'No description text provided by source.'}
              </div>
            </div>
          ) : (
            <div className="p-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
              Select any vacancy to inspect its full description, visa sponsorship status, and AI compatibility analysis.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
