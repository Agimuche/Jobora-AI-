'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import { motion, AnimatePresence } from 'motion/react';
import {
  LayoutDashboard,
  Search,
  Briefcase,
  FileText,
  FileSignature,
  Mail,
  Mic,
  Calendar,
  Brain,
  BarChart3,
  Bot,
  Plug,
  CreditCard,
  Settings,
  Bell,
  Menu,
  X,
  Moon,
  Sun,
  LogOut,
  AlertOctagon,
} from 'lucide-react';
import {
  cancelAllPendingAgentTasks,
  markNotificationRead,
  subscribeUserCollection,
  updateUserProfileFields,
  writeAuditLog,
} from '@/lib/firestore-service';
import { signOutUser } from '@/lib/firebase-client';
import { PWAInstallButton } from './PWAComponents';
import { OverviewView } from './OverviewView';
import { JobDiscoveryView } from './JobDiscoveryView';
import { ApplicationsView } from './ApplicationsView';
import { CvStudioView } from './CvStudioView';
import { EmailCalendarView } from './EmailCalendarView';
import { InterviewPrepView } from './InterviewPrepView';
import { CareerIntelAnalyticsView } from './CareerIntelAnalyticsView';
import { AgentIntegrationsView } from './AgentIntegrationsView';
import type {
  AgentTask,
  AppNotification,
  AuditLog,
  CareerTrack,
  DiscoveredJob,
  EmailRecord,
  GeneratedDocument,
  InterviewRecord,
  JobApplication,
  KnowledgeItem,
  MasterCv,
  UserProfile,
} from '@/lib/types';

interface JoboraWorkspaceProps {
  profile: UserProfile;
  hasWorkspaceToken: boolean;
  onWorkspaceStatusChange: (connected: boolean) => void;
  theme: 'light' | 'dark';
  onThemeChange: (theme: 'light' | 'dark') => void;
}

type NavId =
  | 'overview'
  | 'discovery'
  | 'applications'
  | 'cv-studio'
  | 'cover-letters'
  | 'emails'
  | 'interviews'
  | 'calendar'
  | 'intelligence'
  | 'analytics'
  | 'agent'
  | 'integrations'
  | 'subscription'
  | 'settings';

const NAV_ITEMS: Array<{ id: NavId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'discovery', label: 'AI Job Discovery', icon: Search },
  { id: 'applications', label: 'Applications', icon: Briefcase },
  { id: 'cv-studio', label: 'CV Studio', icon: FileText },
  { id: 'cover-letters', label: 'Cover Letters', icon: FileSignature },
  { id: 'emails', label: 'Email Assistant', icon: Mail },
  { id: 'interviews', label: 'Interview Preparation', icon: Mic },
  { id: 'calendar', label: 'Calendar', icon: Calendar },
  { id: 'intelligence', label: 'Career Intelligence', icon: Brain },
  { id: 'analytics', label: 'Career Analytics', icon: BarChart3 },
  { id: 'agent', label: 'AI Agent Control Center', icon: Bot },
  { id: 'integrations', label: 'Integrations', icon: Plug },
  { id: 'subscription', label: 'Subscription', icon: CreditCard },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function JoboraWorkspace({
  profile,
  hasWorkspaceToken,
  onWorkspaceStatusChange,
  theme,
  onThemeChange,
}: JoboraWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<NavId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [tailorTargetJob, setTailorTargetJob] = useState<DiscoveredJob | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);

  // Real-time Firestore workspace state
  const [knowledge, setKnowledge] = useState<KnowledgeItem[]>([]);
  const [tracks, setTracks] = useState<CareerTrack[]>([]);
  const [masterCvs, setMasterCvs] = useState<MasterCv[]>([]);
  const [jobs, setJobs] = useState<DiscoveredJob[]>([]);
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [documents, setDocuments] = useState<GeneratedDocument[]>([]);
  const [emails, setEmails] = useState<EmailRecord[]>([]);
  const [interviews, setInterviews] = useState<InterviewRecord[]>([]);
  const [tasks, setTasks] = useState<AgentTask[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  useEffect(() => {
    const uid = profile.uid;
    const unsubs = [
      subscribeUserCollection<KnowledgeItem>(uid, 'knowledge', setKnowledge, 150),
      subscribeUserCollection<CareerTrack>(uid, 'tracks', setTracks, 50),
      subscribeUserCollection<MasterCv>(uid, 'masterCvs', setMasterCvs, 20),
      subscribeUserCollection<DiscoveredJob>(uid, 'jobs', setJobs, 150),
      subscribeUserCollection<JobApplication>(uid, 'applications', setApplications, 150),
      subscribeUserCollection<GeneratedDocument>(uid, 'documents', setDocuments, 100),
      subscribeUserCollection<EmailRecord>(uid, 'emails', setEmails, 100),
      subscribeUserCollection<InterviewRecord>(uid, 'interviews', setInterviews, 50),
      subscribeUserCollection<AgentTask>(uid, 'agentTasks', setTasks, 100),
      subscribeUserCollection<AppNotification>(uid, 'notifications', setNotifications, 50),
      subscribeUserCollection<AuditLog>(uid, 'auditLogs', setAuditLogs, 100),
    ];
    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, [profile.uid]);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const activeNavItem = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  const handleQuickEmergencyStop = async () => {
    await updateUserProfileFields(profile.uid, {
      emergencyStopped: true,
      agentState: 'paused',
    });
    const cancelled = await cancelAllPendingAgentTasks(profile.uid);
    await writeAuditLog(
      profile.uid,
      'emergency_stop_topbar',
      profile.email,
      `Triggered Emergency Stop from top bar. Cancelled ${cancelled} pending task(s).`
    );
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0B1220] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1627] shrink-0">
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
          <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white">
            JOBORA AI
          </span>
          <span className="font-mono text-[11px] uppercase text-blue-600 dark:text-blue-400">
            {profile.subscriptionTier}
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors text-left ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-3">
          <div className="w-9 h-9 rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800 relative shrink-0">
            {!avatarFailed ? (
              <Image
                src="/images/default-avatar.jpg"
                alt={profile.fullName}
                fill
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-xs font-bold text-slate-700 dark:text-slate-200">
                {(profile.fullName || 'J').slice(0, 1).toUpperCase()}
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {profile.fullName}
            </div>
            <div className="text-[11px] text-slate-500 truncate">{profile.email}</div>
          </div>
          <button
            type="button"
            onClick={() => signOutUser()}
            title="Sign out"
            className="p-1.5 text-slate-400 hover:text-red-500 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-[#0E1627] h-full flex flex-col border-r border-slate-200 dark:border-slate-800 z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <span className="font-display text-base font-bold text-slate-900 dark:text-white">
                JOBORA AI
              </span>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="p-1 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-0.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-medium text-left ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs text-slate-500 truncate">{profile.email}</span>
              <button
                type="button"
                onClick={() => signOutUser()}
                className="inline-flex items-center gap-1 text-xs text-red-600 font-medium"
              >
                <LogOut className="w-3.5 h-3.5" /> Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-4 md:px-8 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0E1627]/95 backdrop-blur-sm flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
              JOBORA Workspace /{' '}
              <span className="font-medium text-slate-900 dark:text-white">
                {activeNavItem.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton />

            {!profile.emergencyStopped && (
              <button
                type="button"
                onClick={handleQuickEmergencyStop}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400 text-xs font-medium hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
              >
                <AlertOctagon className="w-3.5 h-3.5" /> Emergency Stop
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label="Notifications"
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 relative"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-blue-600 text-white text-[10px] font-mono flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg p-4 z-50">
                  <div className="flex items-center justify-between mb-3">
                    <span className="font-display text-xs font-semibold text-slate-900 dark:text-white">
                      Notifications ({notifications.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4 text-center">No notifications yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                      {notifications.map((n) => (
                        <div key={n.id} className="py-2.5 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <span
                              className={`font-medium ${
                                n.read
                                  ? 'text-slate-500 dark:text-slate-400'
                                  : 'text-slate-900 dark:text-white'
                              }`}
                            >
                              {n.title}
                            </span>
                            {!n.read && (
                              <button
                                type="button"
                                onClick={() => markNotificationRead(profile.uid, n.id)}
                                className="text-blue-600 dark:text-blue-400 shrink-0 hover:underline"
                              >
                                Mark read
                              </button>
                            )}
                          </div>
                          <p className="text-slate-500 mt-0.5">{n.message}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => onThemeChange(theme === 'dark' ? 'light' : 'dark')}
              aria-label="Toggle color theme"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-8 max-w-7xl w-full mx-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.15 }}
            >
              {activeTab === 'overview' && (
                <OverviewView
                  profile={profile}
                  jobs={jobs}
                  applications={applications}
                  interviews={interviews}
                  emails={emails}
                  tasks={tasks}
                  onNavigate={(tab) => setActiveTab(tab as NavId)}
                />
              )}

              {activeTab === 'discovery' && (
                <JobDiscoveryView
                  profile={profile}
                  tracks={tracks}
                  knowledge={knowledge}
                  jobs={jobs}
                  onTailorForJob={(job) => {
                    setTailorTargetJob(job);
                    setActiveTab('cv-studio');
                  }}
                />
              )}

              {activeTab === 'applications' && (
                <ApplicationsView profile={profile} applications={applications} />
              )}

              {activeTab === 'cv-studio' && (
                <CvStudioView
                  mode="cv"
                  profile={profile}
                  knowledge={knowledge}
                  jobs={jobs}
                  documents={documents}
                  initialJob={tailorTargetJob}
                />
              )}

              {activeTab === 'cover-letters' && (
                <CvStudioView
                  mode="cover_letter"
                  profile={profile}
                  knowledge={knowledge}
                  jobs={jobs}
                  documents={documents}
                  initialJob={tailorTargetJob}
                />
              )}

              {(activeTab === 'emails' || activeTab === 'calendar') && (
                <EmailCalendarView
                  activeSection={activeTab}
                  profile={profile}
                  emails={emails}
                  applications={applications}
                  interviews={interviews}
                  hasWorkspaceToken={hasWorkspaceToken}
                  onWorkspaceConnected={() => onWorkspaceStatusChange(true)}
                />
              )}

              {activeTab === 'interviews' && (
                <InterviewPrepView
                  profile={profile}
                  knowledge={knowledge}
                  jobs={jobs}
                  interviews={interviews}
                />
              )}

              {(activeTab === 'intelligence' || activeTab === 'analytics') && (
                <CareerIntelAnalyticsView
                  activeSection={activeTab}
                  profile={profile}
                  knowledge={knowledge}
                  tracks={tracks}
                  masterCvs={masterCvs}
                  jobs={jobs}
                  applications={applications}
                  interviews={interviews}
                  emails={emails}
                />
              )}

              {(activeTab === 'agent' ||
                activeTab === 'integrations' ||
                activeTab === 'subscription' ||
                activeTab === 'settings') && (
                <AgentIntegrationsView
                  activeSection={activeTab}
                  profile={profile}
                  tracks={tracks}
                  knowledge={knowledge}
                  jobs={jobs}
                  applications={applications}
                  emails={emails}
                  interviews={interviews}
                  tasks={tasks}
                  auditLogs={auditLogs}
                  hasWorkspaceToken={hasWorkspaceToken}
                  onWorkspaceStatusChange={onWorkspaceStatusChange}
                  onThemeChange={onThemeChange}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
