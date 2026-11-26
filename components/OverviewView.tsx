'use client';

import React from 'react';
import { ArrowRight, Briefcase, Calendar, CheckCircle2, Mail, Search, ShieldAlert } from 'lucide-react';
import type {
  AgentTask,
  DiscoveredJob,
  EmailRecord,
  InterviewRecord,
  JobApplication,
  UserProfile,
} from '@/lib/types';

interface OverviewViewProps {
  profile: UserProfile;
  jobs: DiscoveredJob[];
  applications: JobApplication[];
  interviews: InterviewRecord[];
  emails: EmailRecord[];
  tasks: AgentTask[];
  onNavigate: (tab: string) => void;
}

export function OverviewView({
  profile,
  jobs,
  applications,
  interviews,
  emails,
  tasks,
  onNavigate,
}: OverviewViewProps) {
  const qualifiedJobs = jobs.filter((j) => j.matchScore >= 70);
  const submittedApps = applications.filter(
    (a) =>
      a.submissionStatus === 'verified_submitted' ||
      ['Submitted', 'Acknowledged', 'Under Review', 'Interview Invited', 'Assessment', 'Second Interview', 'Final Interview', 'Offer Received'].includes(
        a.stage
      )
  );
  const awaitingApps = applications.filter((a) =>
    ['Submitted', 'Acknowledged', 'Under Review'].includes(a.stage)
  );
  const assessments = applications.filter((a) => a.stage === 'Assessment');
  const offers = applications.filter((a) => a.stage === 'Offer Received');
  const rejections = applications.filter((a) => a.stage === 'Rejected');
  const scheduledInterviews = interviews.filter((i) => i.status === 'scheduled');

  const respondedCount = applications.filter((a) =>
    ['Acknowledged', 'Under Review', 'Interview Invited', 'Assessment', 'Second Interview', 'Final Interview', 'Offer Received', 'Rejected'].includes(
      a.stage
    )
  ).length;
  const responseRate =
    submittedApps.length > 0 ? Math.round((respondedCount / submittedApps.length) * 100) : 0;
  const interviewRate =
    submittedApps.length > 0
      ? Math.round(((scheduledInterviews.length + interviews.length) / submittedApps.length) * 100)
      : 0;

  const kpis = [
    { label: 'Jobs Discovered', value: jobs.length },
    { label: 'Qualified Matches', value: qualifiedJobs.length },
    { label: 'Applications Submitted', value: submittedApps.length },
    { label: 'Awaiting Response', value: awaitingApps.length },
    { label: 'Interviews Scheduled', value: scheduledInterviews.length },
    { label: 'Assessments / Offers', value: `${assessments.length} / ${offers.length}` },
    { label: 'Response Rate', value: `${responseRate}%` },
    { label: 'Interview Conversion', value: `${interviewRate}%` },
  ];

  const topMatches = [...jobs].sort((a, b) => b.matchScore - a.matchScore).slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Career Overview
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            {profile.fullName} · {profile.headline || 'Career profile active'} · Mode:{' '}
            <span className="capitalize font-medium text-slate-900 dark:text-white">
              {profile.agentMode}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('discovery')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 transition-colors whitespace-nowrap"
          >
            <Search className="w-3.5 h-3.5" />
            Discover Live Jobs
          </button>
          <button
            type="button"
            onClick={() => onNavigate('agent')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Agent Control Center
          </button>
        </div>
      </div>

      {profile.emergencyStopped && (
        <div className="p-4 rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <ShieldAlert className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0" />
            <p className="text-sm text-red-800 dark:text-red-200">
              Emergency Stop is active. Autonomous submissions and queued agent tasks are paused.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('agent')}
            className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium whitespace-nowrap"
          >
            Manage Agent
          </button>
        </div>
      )}

      {/* Real DB-backed Metrics Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
          >
            <div className="text-xs text-slate-500 dark:text-slate-400">{kpi.label}</div>
            <div className="font-mono text-2xl font-semibold text-slate-900 dark:text-white mt-2 tabular-nums">
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Best Matching Jobs */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Top Matching Vacancies
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('discovery')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {topMatches.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No discovered vacancies yet. Run Live Job Discovery to populate real matching opportunities.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {topMatches.map((job) => (
                <div key={job.id} className="py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {job.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {job.company} · {job.country || job.location} · {job.source}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-sm font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                      {job.matchScore}%
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {job.matchCategory}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Applications & Activity */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Recent Applications &amp; Interviews
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('applications')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              Pipeline <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {applications.length === 0 && scheduledInterviews.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No active applications tracked yet. Select a job in Discovery to prepare your tailored CV and apply.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {applications.slice(0, 5).map((app) => (
                <div key={app.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {app.jobTitle}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {app.company} · {app.stage}
                    </div>
                  </div>
                  <span className="font-mono text-xs text-slate-600 dark:text-slate-300 shrink-0 tabular-nums">
                    {app.submissionStatus === 'verified_submitted' ? 'Verified' : app.modeUsed}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Bottom 3-Column Operational Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white mb-2">
            <Mail className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            Recruitment Inbox
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums text-slate-900 dark:text-white font-semibold">
              {emails.length}
            </span>{' '}
            classified recruitment emails synced ·{' '}
            <span className="font-mono tabular-nums">
              {emails.filter((e) => e.category === 'Interview Invitation').length}
            </span>{' '}
            interview invitations detected.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('emails')}
            className="mt-3 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
          >
            Open Email Assistant
          </button>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white mb-2">
            <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            Upcoming Interviews
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums text-slate-900 dark:text-white font-semibold">
              {scheduledInterviews.length}
            </span>{' '}
            upcoming sessions · {rejections.length} rejections recorded.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('interviews')}
            className="mt-3 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
          >
            Launch Interview Coach
          </button>
        </div>

        <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white mb-2">
            <Briefcase className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            Agent Execution Log
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums text-slate-900 dark:text-white font-semibold">
              {tasks.filter((t) => t.status === 'completed').length}
            </span>{' '}
            completed tasks ·{' '}
            <span className="font-mono tabular-nums">
              {tasks.filter((t) => t.status === 'pending' || t.status === 'awaiting_authorization').length}
            </span>{' '}
            pending review.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('analytics')}
            className="mt-3 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
          >
            <CheckCircle2 className="w-3.5 h-3.5" /> View Career Analytics
          </button>
        </div>
      </div>
    </div>
  );
}
