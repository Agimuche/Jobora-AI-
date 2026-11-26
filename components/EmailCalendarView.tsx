'use client';

import React, { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Mail,
  RefreshCw,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  authorizeGoogleWorkspace,
  getFirebaseIdToken,
  getWorkspaceAccessToken,
} from '@/lib/firebase-client';
import {
  createAgentTask,
  createNotificationIfNew,
  createOrUpdateApplication,
  saveInterviewRecord,
  updateAgentTaskStatus,
  upsertEmailRecord,
  writeAuditLog,
} from '@/lib/firestore-service';
import type {
  EmailCategory,
  EmailRecord,
  InterviewRecord,
  JobApplication,
  UserProfile,
} from '@/lib/types';

interface EmailCalendarViewProps {
  activeSection: 'emails' | 'calendar';
  profile: UserProfile;
  emails: EmailRecord[];
  applications: JobApplication[];
  interviews: InterviewRecord[];
  hasWorkspaceToken: boolean;
  onWorkspaceConnected: () => void;
}

interface CalendarApiEvent {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

const EMAIL_CATEGORIES: Array<EmailCategory | 'ALL'> = [
  'ALL',
  'Interview Invitation',
  'Technical Assessment',
  'Job Offer',
  'Recruiter Enquiry',
  'Document Request',
  'Application Acknowledgement',
  'Follow-up Response',
  'Rejection',
  'Newsletter',
  'Spam/Suspicious',
];

export function EmailCalendarView({
  activeSection,
  profile,
  emails,
  applications,
  interviews,
  hasWorkspaceToken,
  onWorkspaceConnected,
}: EmailCalendarViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [syncingEmails, setSyncingEmails] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Email reply composer & explicit confirmation modal
  const [selectedEmail, setSelectedEmail] = useState<EmailRecord | null>(null);
  const [replySubject, setReplySubject] = useState('');
  const [replyBody, setReplyBody] = useState('');
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);

  // Google Calendar state
  const [calendarEvents, setCalendarEvents] = useState<CalendarApiEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [eventSummary, setEventSummary] = useState('');
  const [eventCompany, setEventCompany] = useState('');
  const [eventRole, setEventRole] = useState('');
  const [eventDate, setEventDate] = useState(() => {
    const d = new Date(Date.now() + 86400000);
    return d.toISOString().slice(0, 16);
  });
  const [eventDurationMins, setEventDurationMins] = useState(45);
  const [eventFormat, setEventFormat] = useState<'video' | 'phone' | 'onsite' | 'assessment'>('video');
  const [eventLocation, setEventLocation] = useState('');
  const [eventNotes, setEventNotes] = useState('');
  const [confirmCalendarOpen, setConfirmCalendarOpen] = useState(false);
  const [creatingEvent, setCreatingEvent] = useState(false);

  const filteredEmails = useMemo(() => {
    return emails.filter((e) => categoryFilter === 'ALL' || e.category === categoryFilter);
  }, [emails, categoryFilter]);

  const ensureWorkspaceToken = async (): Promise<string | null> => {
    const existing = getWorkspaceAccessToken();
    if (existing) return existing;
    const token = await authorizeGoogleWorkspace();
    if (token) onWorkspaceConnected();
    return token;
  };

  const handleSyncGmail = async () => {
    setError(null);
    setSyncMessage(null);
    setSyncingEmails(true);
    let taskId = '';
    try {
      const workspaceToken = await ensureWorkspaceToken();
      if (!workspaceToken) {
        setError('Google Workspace authorization was cancelled or did not return a Gmail token.');
        setSyncingEmails(false);
        return;
      }

      const idToken = await getFirebaseIdToken();
      if (!idToken) throw new Error('Session expired. Please sign in again.');

      taskId = await createAgentTask(profile.uid, {
        taskType: 'sync_emails',
        status: 'running',
        targetTitle: 'Gmail Recruitment Inbox Sync',
        summary: 'Scanning recent recruitment threads and classifying messages',
      });

      const res = await fetch('/api/gmail/sync', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'X-Workspace-Token': workspaceToken,
        },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gmail sync failed');

      const synced = (data.emails || []) as Array<{
        gmailMessageId: string;
        threadId: string;
        fromAddress: string;
        subject: string;
        snippet: string;
        receivedAt: string;
        category: EmailCategory;
        detectedCompany: string;
        suggestedReply: string;
        interviewDetails?: {
          hasInterview: boolean;
          company: string;
          jobTitle: string;
          scheduledAtIso: string;
          format: 'video' | 'phone' | 'onsite' | 'assessment';
          meetingLink: string;
          interviewer: string;
        };
      }>;

      for (const item of synced) {
        const matchedApp = applications.find(
          (a) =>
            item.detectedCompany &&
            a.company.toLowerCase().includes(item.detectedCompany.toLowerCase())
        );

        await upsertEmailRecord(profile.uid, {
          gmailMessageId: item.gmailMessageId,
          threadId: item.threadId,
          fromAddress: item.fromAddress,
          subject: item.subject,
          snippet: item.snippet,
          receivedAt: item.receivedAt,
          category: item.category,
          linkedApplicationId: matchedApp?.id || '',
          suggestedReply: item.suggestedReply,
          replyStatus: item.suggestedReply ? 'drafted' : 'none',
        });

        if (matchedApp) {
          let nextStage = matchedApp.stage;
          if (item.category === 'Interview Invitation') nextStage = 'Interview Invited';
          else if (item.category === 'Technical Assessment') nextStage = 'Assessment';
          else if (item.category === 'Job Offer') nextStage = 'Offer Received';
          else if (item.category === 'Rejection') nextStage = 'Rejected';
          else if (item.category === 'Application Acknowledgement' && matchedApp.stage === 'Submitted') {
            nextStage = 'Acknowledged';
          }

          if (nextStage !== matchedApp.stage) {
            await createOrUpdateApplication(profile.uid, {
              ...matchedApp,
              stage: nextStage,
            });
          }
        }

        if (item.interviewDetails?.hasInterview) {
          await saveInterviewRecord(profile.uid, {
            id: `int_mail_${item.gmailMessageId}`,
            applicationId: matchedApp?.id || '',
            company: item.interviewDetails.company || item.detectedCompany || 'Employer',
            jobTitle: item.interviewDetails.jobTitle || matchedApp?.jobTitle || 'Role Interview',
            scheduledAt: item.interviewDetails.scheduledAtIso || item.receivedAt,
            timezone: profile.timezone || 'UTC',
            format: item.interviewDetails.format || 'video',
            meetingLink: item.interviewDetails.meetingLink || '',
            interviewer: item.interviewDetails.interviewer || '',
            status: 'scheduled',
          });
          await createNotificationIfNew(profile.uid, {
            eventType: 'interview_detected',
            title: `Interview detected: ${item.interviewDetails.company || item.detectedCompany}`,
            message: item.subject,
            dedupeKey: `int_${item.gmailMessageId}`,
          });
        } else if (item.category === 'Job Offer') {
          await createNotificationIfNew(profile.uid, {
            eventType: 'offer_detected',
            title: `Job Offer message from ${item.detectedCompany || item.fromAddress}`,
            message: item.subject,
            dedupeKey: `offer_${item.gmailMessageId}`,
          });
        }
      }

      await updateAgentTaskStatus(
        profile.uid,
        taskId,
        'completed',
        `Synchronized and classified ${synced.length} recruitment email(s)`
      );
      await writeAuditLog(
        profile.uid,
        'gmail_synced',
        profile.email,
        `Synced ${synced.length} recruitment messages from Gmail`
      );
      setSyncMessage(`Synced ${synced.length} recruitment email(s) from Gmail.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to synchronize Gmail.';
      setError(msg);
      if (taskId) {
        await updateAgentTaskStatus(profile.uid, taskId, 'failed', 'Gmail sync error', msg);
      }
    } finally {
      setSyncingEmails(false);
    }
  };

  const handleConfirmSendEmail = async () => {
    if (!selectedEmail) return;
    setSendingEmail(true);
    setError(null);
    try {
      const workspaceToken = await ensureWorkspaceToken();
      if (!workspaceToken) throw new Error('Gmail authorization required.');
      const idToken = await getFirebaseIdToken();
      if (!idToken) throw new Error('Session expired.');

      const emailAddressMatch = selectedEmail.fromAddress.match(/<([^>]+)>/);
      const toAddress = emailAddressMatch ? emailAddressMatch[1] : selectedEmail.fromAddress;

      const res = await fetch('/api/gmail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'X-Workspace-Token': workspaceToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: toAddress,
          subject: replySubject,
          body: replyBody,
          threadId: selectedEmail.threadId || undefined,
          confirmedByUser: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send reply.');

      await upsertEmailRecord(profile.uid, {
        ...selectedEmail,
        suggestedReply: replyBody,
        replyStatus: 'sent',
      });
      await writeAuditLog(
        profile.uid,
        'gmail_reply_sent',
        profile.email,
        `Sent reply to ${toAddress} (${replySubject})`
      );
      setConfirmSendOpen(false);
      setSelectedEmail(null);
      setSyncMessage(`Reply sent to ${toAddress}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send email.');
    } finally {
      setSendingEmail(false);
    }
  };

  const handleFetchCalendarEvents = async () => {
    setError(null);
    setLoadingEvents(true);
    try {
      const workspaceToken = await ensureWorkspaceToken();
      if (!workspaceToken) throw new Error('Google Calendar authorization required.');
      const idToken = await getFirebaseIdToken();
      if (!idToken) throw new Error('Session expired.');

      const res = await fetch('/api/calendar/events', {
        headers: {
          Authorization: `Bearer ${idToken}`,
          'X-Workspace-Token': workspaceToken,
        },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load Calendar events.');
      setCalendarEvents(data.events || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Calendar sync error.');
    } finally {
      setLoadingEvents(false);
    }
  };

  const handleConfirmCreateEvent = async () => {
    setCreatingEvent(true);
    setError(null);
    try {
      const workspaceToken = await ensureWorkspaceToken();
      if (!workspaceToken) throw new Error('Google Calendar authorization required.');
      const idToken = await getFirebaseIdToken();
      if (!idToken) throw new Error('Session expired.');

      const start = new Date(eventDate);
      const end = new Date(start.getTime() + eventDurationMins * 60000);
      const summaryText =
        eventSummary.trim() || `Interview: ${eventRole || 'Role'} at ${eventCompany || 'Company'}`;

      const res = await fetch('/api/calendar/events', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'X-Workspace-Token': workspaceToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          summary: summaryText,
          description: eventNotes,
          location: eventLocation,
          startIso: start.toISOString(),
          endIso: end.toISOString(),
          timeZone: profile.timezone || 'UTC',
          reminderMinutes: [1440, 120, 30],
          confirmedByUser: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to schedule event.');

      await saveInterviewRecord(profile.uid, {
        company: eventCompany.trim() || 'Employer',
        jobTitle: eventRole.trim() || summaryText,
        scheduledAt: start.toISOString(),
        timezone: profile.timezone || 'UTC',
        format: eventFormat,
        meetingLink: eventLocation.startsWith('http') ? eventLocation : '',
        calendarEventId: data.eventId,
        status: 'scheduled',
      });

      await writeAuditLog(
        profile.uid,
        'calendar_event_created',
        profile.email,
        `Scheduled Google Calendar interview: ${summaryText}`
      );

      setConfirmCalendarOpen(false);
      setEventSummary('');
      setEventNotes('');
      setSyncMessage('Interview added to Google Calendar with 24h, 2h, and 30m reminders.');
      await handleFetchCalendarEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create calendar event.');
    } finally {
      setCreatingEvent(false);
    }
  };

  if (activeSection === 'calendar') {
    return (
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Calendar &amp; Interview Reminders
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              Sync primary Google Calendar events and schedule interviews with 24h, 2h, and 30m popup reminders.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleFetchCalendarEvents}
              disabled={loadingEvents}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-60"
            >
              {loadingEvents ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              {hasWorkspaceToken ? 'Refresh Google Calendar' : 'Connect & Load Calendar'}
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        {syncMessage && (
          <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
            {syncMessage}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Schedule Interview Form */}
          <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Schedule Interview Event
            </h2>
            <div className="space-y-3">
              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Event Title</span>
                <input
                  value={eventSummary}
                  onChange={(e) => setEventSummary(e.target.value)}
                  placeholder="Technical Interview — Acme Corp"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Company</span>
                  <input
                    value={eventCompany}
                    onChange={(e) => setEventCompany(e.target.value)}
                    placeholder="Acme Corp"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Role Title</span>
                  <input
                    value={eventRole}
                    onChange={(e) => setEventRole(e.target.value)}
                    placeholder="Senior Engineer"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Date &amp; Time</span>
                  <input
                    type="datetime-local"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Duration (mins)</span>
                  <input
                    type="number"
                    min={15}
                    max={240}
                    value={eventDurationMins}
                    onChange={(e) => setEventDurationMins(Number(e.target.value) || 45)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Format</span>
                  <select
                    value={eventFormat}
                    onChange={(e) => setEventFormat(e.target.value as typeof eventFormat)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  >
                    <option value="video">Video Call</option>
                    <option value="phone">Phone Screen</option>
                    <option value="onsite">Onsite</option>
                    <option value="assessment">Technical Assessment</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Meeting Link / Address</span>
                  <input
                    value={eventLocation}
                    onChange={(e) => setEventLocation(e.target.value)}
                    placeholder="https://meet.google.com/..."
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                </label>
              </div>
              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Preparation Notes</span>
                <textarea
                  rows={2}
                  value={eventNotes}
                  onChange={(e) => setEventNotes(e.target.value)}
                  placeholder="Interviewer details, key topics..."
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </label>

              <button
                type="button"
                onClick={() => setConfirmCalendarOpen(true)}
                className="w-full py-2.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
              >
                Review &amp; Add to Google Calendar
              </button>
            </div>
          </section>

          {/* Upcoming Events & Synced Interviews */}
          <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Tracked Interviews ({interviews.length})
              </h2>
              {interviews.length === 0 ? (
                <p className="text-xs text-slate-500 mt-2">
                  No scheduled interviews recorded yet. Sync Gmail or add an interview event on the left.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 mt-3">
                  {interviews.map((iv) => (
                    <div key={iv.id} className="py-3 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium text-slate-900 dark:text-white">
                          {iv.jobTitle} — {iv.company}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                          {new Date(iv.scheduledAt).toLocaleString()} · {iv.format} · {iv.status}
                        </div>
                      </div>
                      {iv.meetingLink && (
                        <a
                          href={iv.meetingLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                        >
                          Join <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Live Google Calendar Feed ({calendarEvents.length})
              </h2>
              {calendarEvents.length === 0 ? (
                <p className="text-xs text-slate-500 mt-2">
                  Click &ldquo;{hasWorkspaceToken ? 'Refresh Google Calendar' : 'Connect & Load Calendar'}&rdquo; above to load upcoming events directly from your primary Google Calendar.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 mt-3">
                  {calendarEvents.map((ev) => (
                    <div key={ev.id} className="py-3 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                          {ev.summary || '(Untitled Event)'}
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                          {ev.start?.dateTime
                            ? new Date(ev.start.dateTime).toLocaleString()
                            : ev.start?.date || ''}
                          {ev.location ? ` · ${ev.location}` : ''}
                        </div>
                      </div>
                      {ev.htmlLink && (
                        <a
                          href={ev.htmlLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                        >
                          Open <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Explicit User Confirmation Modal for Calendar Event */}
        {confirmCalendarOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Confirm Google Calendar Event
                </h3>
                <button type="button" onClick={() => setConfirmCalendarOpen(false)} className="text-slate-400">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
                <p>
                  <strong>Title:</strong>{' '}
                  {eventSummary.trim() || `Interview: ${eventRole || 'Role'} at ${eventCompany || 'Company'}`}
                </p>
                <p>
                  <strong>When:</strong> {new Date(eventDate).toLocaleString()} ({eventDurationMins} mins ·{' '}
                  {profile.timezone || 'UTC'})
                </p>
                <p>
                  <strong>Reminders:</strong> 24 hours, 2 hours, and 30 minutes before start
                </p>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmCalendarOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={creatingEvent}
                  onClick={handleConfirmCreateEvent}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-60"
                >
                  {creatingEvent ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CalendarIcon className="w-3.5 h-3.5" />}
                  Confirm &amp; Schedule Event
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Email Assistant &amp; Recruitment Inbox
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Synchronize Gmail threads, classify recruitment replies safely, link applications, and confirm before sending replies.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSyncGmail}
          disabled={syncingEmails}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
        >
          {syncingEmails ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
          {hasWorkspaceToken ? 'Sync & Classify Gmail' : 'Connect Gmail & Sync'}
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {syncMessage && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300">
          {syncMessage}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
        >
          {EMAIL_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat === 'ALL' ? 'All Classifications' : cat}
            </option>
          ))}
        </select>
        <div className="text-xs text-slate-500 font-mono tabular-nums">
          {filteredEmails.length} message(s)
        </div>
      </div>

      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <th className="py-3 px-4 font-medium">Sender &amp; Subject</th>
              <th className="py-3 px-4 font-medium">Classification</th>
              <th className="py-3 px-4 font-medium">Received</th>
              <th className="py-3 px-4 font-medium">Reply Status</th>
              <th className="py-3 px-4 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {filteredEmails.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-slate-500">
                  No recruitment emails synced yet. Click &ldquo;{hasWorkspaceToken ? 'Sync & Classify Gmail' : 'Connect Gmail & Sync'}&rdquo; to inspect your Gmail inbox.
                </td>
              </tr>
            ) : (
              filteredEmails.map((mail) => (
                <tr key={mail.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 max-w-md">
                    <div className="font-medium text-slate-900 dark:text-white truncate">{mail.subject}</div>
                    <div className="text-slate-500 truncate mt-0.5">{mail.fromAddress}</div>
                    {mail.snippet && (
                      <div className="text-slate-400 truncate mt-0.5">{mail.snippet}</div>
                    )}
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-700 dark:text-slate-200">
                    {mail.category === 'Spam/Suspicious' ? (
                      <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400">
                        <ShieldAlert className="w-3.5 h-3.5" /> Spam/Suspicious
                      </span>
                    ) : (
                      mail.category
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-500">
                    {mail.receivedAt ? new Date(mail.receivedAt).toLocaleDateString() : '—'}
                  </td>
                  <td className="py-3 px-4">
                    {mail.replyStatus === 'sent' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Sent
                      </span>
                    ) : mail.replyStatus === 'drafted' ? (
                      <span className="text-blue-600 dark:text-blue-400">Draft Ready</span>
                    ) : (
                      <span className="text-slate-400">None</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEmail(mail);
                        setReplySubject(mail.subject.startsWith('Re:') ? mail.subject : `Re: ${mail.subject}`);
                        setReplyBody(mail.suggestedReply || '');
                      }}
                      className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
                    >
                      Review &amp; Reply
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Draft Review Modal */}
      {selectedEmail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Review AI-Drafted Reply
              </h3>
              <button type="button" onClick={() => setSelectedEmail(null)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <strong>To:</strong> {selectedEmail.fromAddress}
              </div>
              <div>
                <strong>Category:</strong> {selectedEmail.category}
              </div>
              {selectedEmail.snippet && (
                <div className="pt-1 text-slate-600 dark:text-slate-300">{selectedEmail.snippet}</div>
              )}
            </div>

            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Subject</span>
              <input
                value={replySubject}
                onChange={(e) => setReplySubject(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Message Body</span>
              <textarea
                rows={7}
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                placeholder="Write or refine your response..."
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedEmail(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
              >
                Close
              </button>
              <button
                type="button"
                disabled={!replyBody.trim()}
                onClick={() => setConfirmSendOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" /> Review Confirmation &amp; Send
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Modal before calling /api/gmail/send */}
      {confirmSendOpen && selectedEmail && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Confirm Outgoing Email
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              JOBORA AI never sends recruitment replies without your explicit approval. Confirm sending this email via your connected Gmail account to{' '}
              <strong>{selectedEmail.fromAddress}</strong>.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmSendOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sendingEmail}
                onClick={handleConfirmSendEmail}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-60"
              >
                {sendingEmail ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Confirm &amp; Send Email
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
