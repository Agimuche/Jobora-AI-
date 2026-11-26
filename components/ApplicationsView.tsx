'use client';

import React, { useMemo, useState } from 'react';
import { Download, ExternalLink, CheckCircle2, Clock, Plus, X } from 'lucide-react';
import {
  createOrUpdateApplication,
  updateApplicationFollowUp,
  writeAuditLog,
} from '@/lib/firestore-service';
import { exportRowsToCsv } from '@/lib/document-export';
import type { ApplicationStage, JobApplication, SubmissionStatus, UserProfile } from '@/lib/types';

interface ApplicationsViewProps {
  profile: UserProfile;
  applications: JobApplication[];
}

function addDaysIso(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString();
}

const STAGES: ApplicationStage[] = [
  'Discovered',
  'Evaluating',
  'Qualified',
  'Preparing Application',
  'Ready for Submission',
  'Submitted',
  'Acknowledged',
  'Under Review',
  'Interview Invited',
  'Assessment',
  'Second Interview',
  'Final Interview',
  'Offer Received',
  'Rejected',
  'Withdrawn',
  'Closed',
];

export function ApplicationsView({ profile, applications }: ApplicationsViewProps) {
  const [viewMode, setViewMode] = useState<'table' | 'pipeline'>('table');
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<string>('ALL');
  const [selectedApp, setSelectedApp] = useState<JobApplication | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);

  // Submission evidence modal state
  const [evidenceRef, setEvidenceRef] = useState('');
  const [evidenceNote, setEvidenceNote] = useState('');
  const [newStage, setNewStage] = useState<ApplicationStage>('Submitted');
  const [newSubStatus, setNewSubStatus] = useState<SubmissionStatus>('verified_submitted');

  // Manual add application state
  const [manualCompany, setManualCompany] = useState('');
  const [manualTitle, setManualTitle] = useState('');
  const [manualUrl, setManualUrl] = useState('');

  const filtered = useMemo(() => {
    return applications.filter((a) => {
      if (stageFilter !== 'ALL' && a.stage !== stageFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        if (!a.company.toLowerCase().includes(q) && !a.jobTitle.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [applications, stageFilter, search]);

  const handleExportCsv = () => {
    exportRowsToCsv(
      [
        'Company',
        'Job Title',
        'Stage',
        'Mode',
        'Submission Status',
        'Confirmation Ref',
        'Applied At',
        'Match Score',
        'Source',
        'URL',
      ],
      filtered.map((a) => [
        a.company,
        a.jobTitle,
        a.stage,
        a.modeUsed,
        a.submissionStatus,
        a.confirmationReference || '',
        a.appliedAt || '',
        a.matchScore ?? 0,
        a.source || '',
        a.applicationUrl || '',
      ]),
      'jobora-applications.csv'
    );
  };

  const handleSaveEvidence = async () => {
    if (!selectedApp) return;
    if (newSubStatus === 'verified_submitted' && !evidenceRef.trim() && !evidenceNote.trim()) {
      return;
    }
    const followUpDate = addDaysIso(profile.followUpDaysFirst || 7);

    await createOrUpdateApplication(profile.uid, {
      ...selectedApp,
      stage: newStage,
      submissionStatus: newSubStatus,
      confirmationReference: evidenceRef.trim(),
      submissionEvidence: evidenceNote.trim(),
      appliedAt: selectedApp.appliedAt || new Date().toISOString(),
      nextFollowUpAt: followUpDate,
    });

    await writeAuditLog(
      profile.uid,
      'application_updated',
      profile.email,
      `Updated ${selectedApp.company} (${selectedApp.jobTitle}) -> ${newStage} (${newSubStatus})`
    );
    setSelectedApp(null);
  };

  const handleRecordFollowUp = async (app: JobApplication) => {
    const nextCount = app.followUpCount + 1;
    const stop = nextCount >= 2;
    const nextDate = stop ? '' : addDaysIso(profile.followUpDaysSecond || 14);

    await updateApplicationFollowUp(profile.uid, app.id, {
      nextFollowUpAt: nextDate,
      followUpCount: nextCount,
      followUpStopped: stop,
      notes: `${app.notes ? app.notes + ' | ' : ''}Follow-up #${nextCount} logged on ${new Date().toLocaleDateString()}`,
    });
    await writeAuditLog(
      profile.uid,
      'followup_recorded',
      profile.email,
      `Logged follow-up #${nextCount} for ${app.company}`
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Applications &amp; Career CRM
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Track every application stage, verified submission evidence, and automated follow-up schedules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
          >
            <Plus className="w-3.5 h-3.5" /> Add Application
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium ${
              viewMode === 'table'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Table View
          </button>
          <button
            type="button"
            onClick={() => setViewMode('pipeline')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium ${
              viewMode === 'pipeline'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Pipeline View
          </button>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
          >
            <option value="ALL">All Stages</option>
            {STAGES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search company or role..."
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
          />
        </div>
      </div>

      {viewMode === 'table' ? (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 font-medium">Role &amp; Company</th>
                <th className="py-3 px-4 font-medium">Stage</th>
                <th className="py-3 px-4 font-medium">Submission Evidence</th>
                <th className="py-3 px-4 font-medium text-right">Match</th>
                <th className="py-3 px-4 font-medium">Follow-up</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    No applications recorded yet. Queue jobs from AI Job Discovery or click &ldquo;Add Application&rdquo;.
                  </td>
                </tr>
              ) : (
                filtered.map((app) => (
                  <tr key={app.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900 dark:text-white">{app.jobTitle}</div>
                      <div className="text-slate-500">
                        {app.company} · {app.source || 'Direct'}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-700 dark:text-slate-200">
                      {app.stage}
                    </td>
                    <td className="py-3 px-4">
                      {app.submissionStatus === 'verified_submitted' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {app.confirmationReference || 'Verified'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                          <Clock className="w-3.5 h-3.5" />
                          {app.submissionStatus.replace(/_/g, ' ')}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {app.matchScore ? `${app.matchScore}%` : '—'}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-500">
                      {app.followUpStopped
                        ? 'Stopped'
                        : `${app.followUpCount}/2 sent`}
                    </td>
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedApp(app);
                          setNewStage(app.stage);
                          setNewSubStatus(app.submissionStatus);
                          setEvidenceRef(app.confirmationReference || '');
                          setEvidenceNote(app.submissionEvidence || '');
                        }}
                        className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
                      >
                        Update / Evidence
                      </button>
                      {!app.followUpStopped && app.submissionStatus === 'verified_submitted' && (
                        <button
                          type="button"
                          onClick={() => handleRecordFollowUp(app)}
                          className="text-slate-600 dark:text-slate-300 hover:underline"
                        >
                          Log Follow-up
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4 overflow-x-auto">
          {(
            [
              'Preparing Application',
              'Ready for Submission',
              'Submitted',
              'Interview Invited',
              'Offer Received',
            ] as ApplicationStage[]
          ).map((colStage) => {
            const items = filtered.filter((a) => a.stage === colStage);
            return (
              <div
                key={colStage}
                className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">
                    {colStage}
                  </span>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">{items.length}</span>
                </div>
                <div className="space-y-2">
                  {items.map((app) => (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => {
                        setSelectedApp(app);
                        setNewStage(app.stage);
                        setNewSubStatus(app.submissionStatus);
                        setEvidenceRef(app.confirmationReference || '');
                        setEvidenceNote(app.submissionEvidence || '');
                      }}
                      className="w-full text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 transition-colors"
                    >
                      <div className="text-xs font-medium text-slate-900 dark:text-white truncate">
                        {app.jobTitle}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                        {app.company}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Update Stage & Submission Evidence Modal */}
      {selectedApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {selectedApp.jobTitle} — {selectedApp.company}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedApp(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedApp.applicationUrl && (
              <a
                href={selectedApp.applicationUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-blue-600 dark:text-blue-400 hover:underline"
              >
                Open Employer Portal to Submit <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Pipeline Stage</span>
                <select
                  value={newStage}
                  onChange={(e) => setNewStage(e.target.value as ApplicationStage)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  {STAGES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Submission Verification
                </span>
                <select
                  value={newSubStatus}
                  onChange={(e) => setNewSubStatus(e.target.value as SubmissionStatus)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="not_submitted">Not Submitted</option>
                  <option value="awaiting_approval">Awaiting Approval</option>
                  <option value="verified_submitted">Verified Submitted (Requires Evidence)</option>
                  <option value="submission_status_unknown">Submission Status Unknown</option>
                  <option value="failed">Failed</option>
                </select>
              </label>
            </div>

            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Confirmation Reference ID / Email Subject
              </span>
              <input
                value={evidenceRef}
                onChange={(e) => setEvidenceRef(e.target.value)}
                placeholder="e.g. GH-992841 or Confirmation page screenshot ID"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Submission Evidence Summary
              </span>
              <textarea
                rows={3}
                value={evidenceNote}
                onChange={(e) => setEvidenceNote(e.target.value)}
                placeholder="Record confirmation message, API receipt, or verification note..."
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedApp(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEvidence}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
              >
                Save Verified Update
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Add Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Track External Application
            </h3>
            <input
              value={manualCompany}
              onChange={(e) => setManualCompany(e.target.value)}
              placeholder="Employer / Company Name"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <input
              value={manualTitle}
              onChange={(e) => setManualTitle(e.target.value)}
              placeholder="Job Title"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <input
              value={manualUrl}
              onChange={(e) => setManualUrl(e.target.value)}
              placeholder="Application URL (https://...)"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!manualCompany.trim() || !manualTitle.trim()) return;
                  await createOrUpdateApplication(profile.uid, {
                    company: manualCompany.trim(),
                    jobTitle: manualTitle.trim(),
                    source: 'Manual',
                    applicationUrl: manualUrl.trim(),
                    stage: 'Ready for Submission',
                    modeUsed: 'manual',
                    submissionStatus: 'not_submitted',
                    followUpCount: 0,
                    followUpStopped: false,
                  });
                  setManualCompany('');
                  setManualTitle('');
                  setManualUrl('');
                  setShowAddModal(false);
                }}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium"
              >
                Create Record
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
