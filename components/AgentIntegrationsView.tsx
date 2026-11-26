'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  Download,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Shield,
  Sliders,
  Trash2,
} from 'lucide-react';
import {
  authorizeGoogleWorkspace,
  disconnectWorkspaceToken,
  getFirebaseIdToken,
  signOutUser,
} from '@/lib/firebase-client';
import {
  cancelAllPendingAgentTasks,
  createAgentTask,
  createOrUpdateApplication,
  deleteAllUserWorkspaceData,
  getPlatformConfig,
  savePlatformConfig,
  updateAgentTaskStatus,
  updateUserProfileFields,
  upsertDiscoveredJob,
  writeAuditLog,
} from '@/lib/firestore-service';
import { exportJsonFile } from '@/lib/document-export';
import {
  DEFAULT_MATCH_WEIGHTS,
  type AgentMode,
  type AgentTask,
  type AuditLog,
  type CareerTrack,
  type DiscoveredJob,
  type EmailRecord,
  type InterviewRecord,
  type JobApplication,
  type KnowledgeItem,
  type PlatformConfig,
  type SubscriptionTier,
  type UserProfile,
} from '@/lib/types';

interface AgentIntegrationsViewProps {
  activeSection: 'agent' | 'integrations' | 'subscription' | 'settings';
  profile: UserProfile;
  tracks: CareerTrack[];
  knowledge: KnowledgeItem[];
  jobs: DiscoveredJob[];
  applications: JobApplication[];
  emails: EmailRecord[];
  interviews: InterviewRecord[];
  tasks: AgentTask[];
  auditLogs: AuditLog[];
  hasWorkspaceToken: boolean;
  onWorkspaceStatusChange: (connected: boolean) => void;
  onThemeChange: (theme: 'light' | 'dark') => void;
}

interface IntegrationsStatusResponse {
  aiProviders: Array<{ id: string; name: string; configured: boolean }>;
  payments: { paystackConfigured: boolean; stripeConfigured: boolean };
  emailProviders: { gmailSupported: boolean; outlookConfigured: boolean };
  jobSources: Array<{ name: string; mode: string; status: string }>;
}

const ADMIN_EMAIL = 'agimuche1@gmail.com';

export function AgentIntegrationsView({
  activeSection,
  profile,
  tracks,
  knowledge,
  jobs,
  applications,
  emails,
  interviews,
  tasks,
  auditLogs,
  hasWorkspaceToken,
  onWorkspaceStatusChange,
  onThemeChange,
}: AgentIntegrationsViewProps) {
  const [runningCycle, setRunningCycle] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Settings form state
  const [fullName, setFullName] = useState(profile.fullName || '');
  const [timezone, setTimezone] = useState(profile.timezone || 'UTC');
  const [followUpFirst, setFollowUpFirst] = useState(profile.followUpDaysFirst ?? 7);
  const [followUpSecond, setFollowUpSecond] = useState(profile.followUpDaysSecond ?? 14);
  const [maxDaily, setMaxDaily] = useState(profile.maxDailyApplications ?? 5);
  const [maxWeekly, setMaxWeekly] = useState(profile.maxWeeklyApplications ?? 25);

  // Account deletion modal
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteTyped, setDeleteTyped] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  // Integrations & Admin config
  const [intStatus, setIntStatus] = useState<IntegrationsStatusResponse | null>(null);
  const [platformCfg, setPlatformCfg] = useState<PlatformConfig | null>(null);

  const isAdmin = profile.email.toLowerCase() === ADMIN_EMAIL;

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      if (activeSection === 'integrations' || activeSection === 'subscription' || activeSection === 'settings') {
        try {
          const token = await getFirebaseIdToken();
          if (token) {
            const res = await fetch('/api/integrations/status', {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (res.ok && mounted) {
              setIntStatus(await res.json());
            }
          }
          const cfg = await getPlatformConfig();
          if (mounted) setPlatformCfg(cfg);
        } catch {
          // ignore transient load failure
        }
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, [activeSection]);

  const handleSetAgentMode = async (mode: AgentMode) => {
    setError(null);
    await updateUserProfileFields(profile.uid, {
      agentMode: mode,
      agentState: profile.emergencyStopped ? 'paused' : mode === 'manual' ? 'paused' : 'active',
    });
    await writeAuditLog(profile.uid, 'agent_mode_changed', profile.email, `Switched mode to ${mode}`);
  };

  const handleToggleAgentActive = async () => {
    setError(null);
    const nextPaused = profile.agentState !== 'paused';
    await updateUserProfileFields(profile.uid, {
      emergencyStopped: false,
      agentState: nextPaused ? 'paused' : 'active',
    });
    await writeAuditLog(
      profile.uid,
      nextPaused ? 'agent_paused' : 'agent_resumed',
      profile.email,
      nextPaused ? 'Paused agent execution' : 'Resumed agent execution'
    );
  };

  const handleEmergencyStop = async () => {
    setError(null);
    await updateUserProfileFields(profile.uid, {
      emergencyStopped: true,
      agentState: 'paused',
    });
    const cancelled = await cancelAllPendingAgentTasks(profile.uid);
    await writeAuditLog(
      profile.uid,
      'emergency_stop_activated',
      profile.email,
      `Emergency Stop activated. Cancelled ${cancelled} pending task(s).`
    );
    setStatusMessage(`Emergency Stop activated. Cancelled ${cancelled} pending agent task(s).`);
  };

  const handleRunAgentCycle = async () => {
    if (profile.emergencyStopped || profile.agentState === 'paused') {
      setError('Resume the agent and clear Emergency Stop before running a cycle.');
      return;
    }
    setError(null);
    setStatusMessage(null);
    setRunningCycle(true);
    let taskId = '';
    try {
      const token = await getFirebaseIdToken();
      if (!token) throw new Error('Authentication expired.');

      const activeTrack = tracks.find((t) => !t.isPaused) || tracks[0];
      const keywords = activeTrack?.desiredTitles || [profile.headline || 'Software Engineer'];

      await updateUserProfileFields(profile.uid, { agentState: 'searching' });
      taskId = await createAgentTask(profile.uid, {
        taskType: 'discover_jobs',
        status: 'running',
        targetTitle: activeTrack?.name || 'Autonomous Cycle',
        summary: `Discovering roles for ${keywords.join(', ')}`,
      });

      const discoverRes = await fetch('/api/jobs/discover', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          keywords,
          preferredCountries: activeTrack?.preferredCountries || [],
          excludedEmployers: activeTrack?.excludedEmployers || [],
        }),
      });
      const discoverData = await discoverRes.json();
      if (!discoverRes.ok) throw new Error(discoverData.error || 'Discovery step failed');

      const discoveredList = (discoverData.jobs || []).slice(0, 12);
      const savedJobs: DiscoveredJob[] = [];

      for (const j of discoveredList) {
        const id = await upsertDiscoveredJob(profile.uid, j);
        savedJobs.push({ ...j, id, ownerId: profile.uid });
      }

      await updateUserProfileFields(profile.uid, { agentState: 'evaluating' });
      const verifiedFacts = knowledge
        .map((k) => `${k.itemType}: ${k.title}${k.organization ? ` at ${k.organization}` : ''}`)
        .join('\n');

      let preparedCount = 0;
      const capRemaining = Math.max(0, (profile.maxDailyApplications ?? 5) - applications.length);

      for (const job of savedJobs.slice(0, Math.min(3, Math.max(1, capRemaining)))) {
        const matchRes = await fetch('/api/jobs/match', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            jobTitle: job.title,
            company: job.company,
            description: job.description || '',
            location: job.location || '',
            country: job.country || '',
            remoteScope: job.remoteScope || 'international_remote',
            sponsorshipStatus: job.sponsorshipStatus,
            verifiedFacts,
            track: activeTrack
              ? {
                  desiredTitles: activeTrack.desiredTitles,
                  preferredCountries: activeTrack.preferredCountries,
                  visaSponsorshipPreference: activeTrack.visaSponsorshipPreference,
                }
              : undefined,
            weights: DEFAULT_MATCH_WEIGHTS,
          }),
        });

        if (matchRes.ok) {
          const match = await matchRes.json();
          await upsertDiscoveredJob(profile.uid, {
            ...job,
            matchScore: match.matchScore,
            matchCategory: match.matchCategory,
            matchExplanation: match.explanation,
            matchingSkills: match.matchingSkills,
            missingSkills: match.missingSkills,
          });

          if (match.matchScore >= 70 && preparedCount < capRemaining) {
            await createOrUpdateApplication(profile.uid, {
              jobId: job.id,
              company: job.company,
              jobTitle: job.title,
              source: job.source,
              applicationUrl: job.applicationUrl,
              country: job.country,
              matchScore: match.matchScore,
              stage: profile.agentMode === 'autopilot' ? 'Ready for Submission' : 'Preparing Application',
              modeUsed: profile.agentMode,
              submissionStatus: 'awaiting_approval',
              followUpCount: 0,
              followUpStopped: false,
            });
            preparedCount++;
          }
        }
      }

      await updateAgentTaskStatus(
        profile.uid,
        taskId,
        'completed',
        `Discovered ${savedJobs.length} live jobs and queued ${preparedCount} high-match package(s) awaiting review/submission.`
      );
      await updateUserProfileFields(profile.uid, {
        agentState: 'active',
        lastAgentRunAt: new Date().toISOString(),
      });
      await writeAuditLog(
        profile.uid,
        'agent_cycle_completed',
        profile.email,
        `Agent cycle saved ${savedJobs.length} jobs and prepared ${preparedCount} application(s)`
      );
      setStatusMessage(
        `Cycle complete: saved ${savedJobs.length} live jobs and prepared ${preparedCount} qualified application(s).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Agent cycle failed.';
      setError(msg);
      if (taskId) {
        await updateAgentTaskStatus(profile.uid, taskId, 'failed', 'Agent cycle stopped', msg);
      }
      await updateUserProfileFields(profile.uid, { agentState: 'paused' });
    } finally {
      setRunningCycle(false);
    }
  };

  if (activeSection === 'agent') {
    return (
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              AI Agent Control Center
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              State: <strong className="capitalize text-slate-900 dark:text-white">{profile.agentState.replace('_', ' ')}</strong> ·
              Mode: <strong className="capitalize text-slate-900 dark:text-white">{profile.agentMode}</strong> ·
              Emergency Stop: <strong>{profile.emergencyStopped ? 'ENGAGED' : 'Clear'}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleAgentActive}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {profile.agentState === 'paused' ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {profile.agentState === 'paused' ? 'Resume Agent' : 'Pause Agent'}
            </button>
            <button
              type="button"
              onClick={handleRunAgentCycle}
              disabled={runningCycle || profile.emergencyStopped}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50"
            >
              {runningCycle ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              Run Agent Cycle Now
            </button>
            <button
              type="button"
              onClick={handleEmergencyStop}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700"
            >
              <AlertOctagon className="w-3.5 h-3.5" /> Emergency Stop
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        {statusMessage && (
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
            {statusMessage}
          </div>
        )}

        {/* Operating Mode Switcher */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(
            [
              {
                id: 'manual',
                title: 'Manual Mode',
                desc: 'Discovers jobs and drafts tailored CVs/cover letters. You submit every application manually.',
              },
              {
                id: 'assisted',
                title: 'Assisted Mode',
                desc: 'Matches and prepares full application packages, pausing at submission for your explicit confirmation.',
              },
              {
                id: 'autopilot',
                title: 'Full Autopilot Mode',
                desc: 'Continuously discovers, scores, prepares, and queues applications up to your daily/weekly safety limits.',
              },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => handleSetAgentMode(mode.id)}
              className={`p-5 rounded-xl border text-left transition-colors ${
                profile.agentMode === mode.id
                  ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
              }`}
            >
              <div className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                {mode.title}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                {mode.desc}
              </p>
            </button>
          ))}
        </div>

        {/* Agent Tasks & Immutable Audit Log */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
              Agent Task Execution Log ({tasks.length})
            </h2>
            {tasks.length === 0 ? (
              <p className="text-xs text-slate-500">No agent tasks executed yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
                {tasks.map((t) => (
                  <div key={t.id} className="py-3 text-xs">
                    <div className="flex justify-between font-medium text-slate-900 dark:text-white">
                      <span>{t.targetTitle}</span>
                      <span className="capitalize font-mono text-slate-500">{t.status}</span>
                    </div>
                    <p className="text-slate-500 mt-0.5">{t.summary}</p>
                    {t.errorMessage && <p className="text-red-500 mt-0.5">{t.errorMessage}</p>}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
              Immutable Security &amp; Activity Audit Trail ({auditLogs.length})
            </h2>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-slate-500">No audit logs recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
                {auditLogs.map((log) => (
                  <div key={log.id} className="py-2.5 text-xs">
                    <div className="flex justify-between font-medium text-slate-900 dark:text-white">
                      <span>{log.action}</span>
                      <span className="text-slate-400">{log.actor}</span>
                    </div>
                    <p className="text-slate-500 mt-0.5">{log.details}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  if (activeSection === 'integrations') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Connected Integrations &amp; Data Sources
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Live status of Google Workspace OAuth, recruitment job boards, AI providers, and payment gateways.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <section className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Email &amp; Calendar OAuth
            </h2>
            <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-white">
                  Google Gmail &amp; Calendar
                </div>
                <div className="text-xs text-slate-500">
                  {hasWorkspaceToken
                    ? 'Active OAuth 2.0 session token in memory'
                    : 'Not connected in current browser session'}
                </div>
              </div>
              {hasWorkspaceToken ? (
                <button
                  type="button"
                  onClick={() => {
                    disconnectWorkspaceToken();
                    onWorkspaceStatusChange(false);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
                >
                  Disconnect Session
                </button>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    const tok = await authorizeGoogleWorkspace();
                    if (tok) onWorkspaceStatusChange(true);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium"
                >
                  Connect Google Workspace
                </button>
              )}
            </div>

            <div className="flex items-center justify-between py-2 text-xs">
              <div>
                <div className="font-medium text-slate-900 dark:text-white">Microsoft Outlook / Graph</div>
                <div className="text-slate-500">
                  {intStatus?.emailProviders.outlookConfigured
                    ? 'Configured via server environment'
                    : 'Requires MICROSOFT_CLIENT_ID & MICROSOFT_CLIENT_SECRET in server environment'}
                </div>
              </div>
              <span className="font-mono text-slate-500">
                {intStatus?.emailProviders.outlookConfigured ? 'Configured' : 'Optional'}
              </span>
            </div>
          </section>

          <section className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Live Recruitment Job Feeds
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {(intStatus?.jobSources || []).map((src) => (
                <div key={src.name} className="py-2 flex items-center justify-between">
                  <div>
                    <span className="font-medium text-slate-900 dark:text-white">{src.name}</span>
                    <span className="text-slate-500 ml-2">· {src.mode}</span>
                  </div>
                  <span className="text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> {src.status}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              AI Orchestration Providers (Server-Side)
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {(intStatus?.aiProviders || []).map((prov) => (
                <div key={prov.id} className="py-2 flex items-center justify-between">
                  <span className="font-medium text-slate-900 dark:text-white">{prov.name}</span>
                  <span className={prov.configured ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}>
                    {prov.configured ? 'Configured' : 'Not set'}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Cross-Platform Packaging Status
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Web App &amp; Installable PWA are live now. Native Android/iOS (Capacitor) and Windows/macOS (Tauri) packaging configurations are included in the repository for store/desktop compilation.
            </p>
          </section>
        </div>
      </div>
    );
  }

  if (activeSection === 'subscription') {
    const tiers: Array<{
      id: SubscriptionTier;
      name: string;
      priceUsd: number;
      priceNgn: number;
      features: string[];
    }> = [
      {
        id: 'free',
        name: 'Free Plan',
        priceUsd: 0,
        priceNgn: 0,
        features: [
          `Up to ${platformCfg?.freeMonthlyCvLimit ?? 5} tailored CVs per month`,
          'Live global job discovery & compatibility scoring',
          'Manual application tracking CRM',
        ],
      },
      {
        id: 'pro',
        name: 'Pro Plan',
        priceUsd: platformCfg?.proMonthlyPriceUsd ?? 24,
        priceNgn: platformCfg?.proMonthlyPriceNgn ?? 38000,
        features: [
          'Unlimited tailored CVs & cover letters (PDF & DOCX)',
          'Gmail & Google Calendar interview intelligence',
          'Assisted AI mode & unlimited mock interview coaching',
        ],
      },
      {
        id: 'autopilot',
        name: 'Autopilot Plan',
        priceUsd: platformCfg?.autopilotMonthlyPriceUsd ?? 59,
        priceNgn: platformCfg?.autopilotMonthlyPriceNgn ?? 92000,
        features: [
          'Full Autopilot autonomous cycles with daily safety caps',
          'Multi-track global & visa sponsorship automation',
          'Priority follow-up cadence & career analytics',
        ],
      },
    ];

    const billingLive = Boolean(intStatus?.payments.paystackConfigured || intStatus?.payments.stripeConfigured);

    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Subscription &amp; Billing Plans
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Current Workspace Tier:{' '}
            <strong className="capitalize text-slate-900 dark:text-white">{profile.subscriptionTier}</strong>
          </p>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
          {billingLive ? (
            <span>
              Live payment processor configured ({intStatus?.payments.paystackConfigured ? 'Paystack' : ''}{' '}
              {intStatus?.payments.stripeConfigured ? 'Stripe' : ''}).
            </span>
          ) : (
            <span>
              Paystack and Stripe live checkout require setting <code>PAYSTACK_SECRET_KEY</code> or{' '}
              <code>STRIPE_SECRET_KEY</code> in your server environment variables. No mock payment charges are simulated.
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {tiers.map((tier) => {
            const isCurrent = profile.subscriptionTier === tier.id;
            return (
              <div
                key={tier.id}
                className={`p-6 rounded-xl border flex flex-col justify-between ${
                  isCurrent
                    ? 'border-blue-600 bg-white dark:bg-slate-900'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                      {tier.name}
                    </h2>
                    {isCurrent && (
                      <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="mt-3 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                    ${tier.priceUsd}
                    <span className="text-xs font-normal text-slate-500"> / mo</span>
                  </div>
                  {tier.priceNgn > 0 && (
                    <div className="font-mono text-xs text-slate-500 tabular-nums">
                      or ₦{tier.priceNgn.toLocaleString()} / mo (Paystack)
                    </div>
                  )}
                  <ul className="mt-5 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                    {tier.features.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
                  {isCurrent
                    ? 'Currently active on your account.'
                    : billingLive
                    ? 'Ready for live checkout via configured provider.'
                    : 'Configure Paystack/Stripe keys in .env to enable live checkout.'}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Settings & Admin Control Panel
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Settings, Privacy &amp; Data Controls
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
          Manage profile preferences, agent safety caps, NDPA/GDPR data export, and account deletion.
        </p>
      </div>

      {statusMessage && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
          {statusMessage}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
            <Sliders className="w-4 h-4 text-blue-600" />
            Profile &amp; Agent Limits
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Full Name</span>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Timezone</span>
              <input
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Max Daily Applications</span>
              <input
                type="number"
                min={1}
                max={50}
                value={maxDaily}
                onChange={(e) => setMaxDaily(Number(e.target.value) || 5)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Max Weekly Applications</span>
              <input
                type="number"
                min={1}
                max={250}
                value={maxWeekly}
                onChange={(e) => setMaxWeekly(Number(e.target.value) || 25)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">First Follow-up (Days)</span>
              <input
                type="number"
                min={1}
                max={60}
                value={followUpFirst}
                onChange={(e) => setFollowUpFirst(Number(e.target.value) || 7)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Second Follow-up (Days)</span>
              <input
                type="number"
                min={1}
                max={90}
                value={followUpSecond}
                onChange={(e) => setFollowUpSecond(Number(e.target.value) || 14)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500">Theme:</span>
              <button
                type="button"
                onClick={() => onThemeChange('light')}
                className={`px-3 py-1 rounded-md border text-xs ${
                  (profile.theme || 'light') === 'light'
                    ? 'border-blue-600 text-blue-600'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                Light
              </button>
              <button
                type="button"
                onClick={() => onThemeChange('dark')}
                className={`px-3 py-1 rounded-md border text-xs ${
                  profile.theme === 'dark'
                    ? 'border-blue-600 text-blue-400'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                Dark
              </button>
            </div>

            <button
              type="button"
              onClick={async () => {
                // Separate updates to align with Firestore affectedKeys() rule branches
                await updateUserProfileFields(profile.uid, {
                  fullName: fullName.trim() || profile.fullName,
                  timezone: timezone.trim() || 'UTC',
                });
                await updateUserProfileFields(profile.uid, {
                  maxDailyApplications: maxDaily,
                  maxWeeklyApplications: maxWeekly,
                  followUpDaysFirst: followUpFirst,
                  followUpDaysSecond: followUpSecond,
                });
                await writeAuditLog(profile.uid, 'settings_saved', profile.email, 'Updated workspace preferences & caps');
                setStatusMessage('Settings saved.');
              }}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
            >
              Save Settings
            </button>
          </div>
        </section>

        {/* Privacy, Export, Account Deletion */}
        <section className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
            <Shield className="w-4 h-4 text-blue-600" />
            NDPA / GDPR Data Portability &amp; Deletion
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Download a complete JSON archive of your profile, verified career knowledge, tracks, discovered jobs, applications, emails, interviews, and audit logs, or permanently erase your workspace.
          </p>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => {
                exportJsonFile(
                  {
                    exportedAt: new Date().toISOString(),
                    profile,
                    knowledge,
                    tracks,
                    jobs,
                    applications,
                    emails,
                    interviews,
                    tasks,
                    auditLogs,
                  },
                  `jobora-data-export-${profile.uid.slice(0, 8)}.json`
                );
                writeAuditLog(profile.uid, 'gdpr_data_exported', profile.email, 'Exported full personal career archive');
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" /> Export My Data (JSON)
            </button>

            <button
              type="button"
              onClick={() => setDeleteConfirmOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete Account &amp; Workspace Data
            </button>
          </div>
        </section>
      </div>

      {/* Admin Platform Config Panel (Strict RBAC: agimuche1@gmail.com only; no private user document access) */}
      {isAdmin && platformCfg && (
        <section className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Platform Administration Console ({ADMIN_EMAIL})
          </h2>
          <p className="text-xs text-slate-500">
            Controls global SaaS tier limits, USD/NGN pricing display, and default AI provider without exposing any private user CVs or emails.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <label className="block">
              <span className="text-xs text-slate-500">Free Monthly CV Limit</span>
              <input
                type="number"
                value={platformCfg.freeMonthlyCvLimit}
                onChange={(e) =>
                  setPlatformCfg({ ...platformCfg, freeMonthlyCvLimit: Number(e.target.value) || 5 })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums"
              />
            </label>
            <label className="block">
              <span className="text-xs text-slate-500">Pro Price (USD)</span>
              <input
                type="number"
                value={platformCfg.proMonthlyPriceUsd}
                onChange={(e) =>
                  setPlatformCfg({ ...platformCfg, proMonthlyPriceUsd: Number(e.target.value) || 24 })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums"
              />
            </label>
            <label className="block">
              <span className="text-xs text-slate-500">Autopilot Price (USD)</span>
              <input
                type="number"
                value={platformCfg.autopilotMonthlyPriceUsd}
                onChange={(e) =>
                  setPlatformCfg({ ...platformCfg, autopilotMonthlyPriceUsd: Number(e.target.value) || 59 })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums"
              />
            </label>
            <label className="block">
              <span className="text-xs text-slate-500">Default AI Provider</span>
              <select
                value={platformCfg.defaultAiProvider}
                onChange={(e) =>
                  setPlatformCfg({
                    ...platformCfg,
                    defaultAiProvider: e.target.value as PlatformConfig['defaultAiProvider'],
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="gemini">Google Gemini</option>
                <option value="anthropic">Anthropic Claude</option>
                <option value="openai">OpenAI</option>
              </select>
            </label>
          </div>
          <button
            type="button"
            onClick={async () => {
              await savePlatformConfig({
                freeMonthlyCvLimit: platformCfg.freeMonthlyCvLimit,
                proMonthlyPriceUsd: platformCfg.proMonthlyPriceUsd,
                autopilotMonthlyPriceUsd: platformCfg.autopilotMonthlyPriceUsd,
                proMonthlyPriceNgn: platformCfg.proMonthlyPriceNgn ?? 38000,
                autopilotMonthlyPriceNgn: platformCfg.autopilotMonthlyPriceNgn ?? 92000,
                defaultAiProvider: platformCfg.defaultAiProvider,
                enabledSources: platformCfg.enabledSources,
              });
              setStatusMessage('Platform configuration saved.');
            }}
            className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium"
          >
            Save Platform Config
          </button>
        </section>
      )}

      {/* Account Deletion Confirmation Modal */}
      {deleteConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-red-600 dark:text-red-400">
              Permanently Delete Career Workspace?
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              This will permanently remove your profile, Master CVs, verified knowledge base, applications, emails, and interviews from Firestore. Type <strong>DELETE</strong> below to confirm.
            </p>
            <input
              value={deleteTyped}
              onChange={(e) => setDeleteTyped(e.target.value)}
              placeholder="Type DELETE to confirm"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDeleteConfirmOpen(false);
                  setDeleteTyped('');
                }}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteTyped !== 'DELETE' || deletingAccount}
                onClick={async () => {
                  setDeletingAccount(true);
                  await deleteAllUserWorkspaceData(profile.uid);
                  await signOutUser();
                }}
                className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-medium disabled:opacity-40"
              >
                {deletingAccount ? 'Deleting...' : 'Confirm Permanent Deletion'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
