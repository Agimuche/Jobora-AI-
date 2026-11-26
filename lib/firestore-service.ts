'use client';

import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  getDocs,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase-client';
import { toFirestoreSafeId } from './security';
import type {
  UserProfile,
  KnowledgeItem,
  CareerTrack,
  MasterCv,
  DiscoveredJob,
  JobApplication,
  GeneratedDocument,
  EmailRecord,
  InterviewRecord,
  AgentTask,
  AppNotification,
  AuditLog,
  PlatformConfig,
} from './types';

function clamp(str: string | undefined, max: number): string {
  return (str ?? '').trim().slice(0, max);
}

export async function ensureUserProfile(params: {
  uid: string;
  email: string;
  displayName?: string | null;
}): Promise<UserProfile> {
  const ref = doc(db, 'users', params.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const initialProfile = {
      uid: params.uid,
      email: clamp(params.email, 320),
      fullName: clamp(params.displayName || params.email.split('@')[0] || 'JOBORA Member', 120),
      phone: '',
      country: '',
      city: '',
      headline: '',
      summary: '',
      linkedinUrl: '',
      githubUrl: '',
      portfolioUrl: '',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      theme: 'light' as const,
      onboardingCompleted: false,
      onboardingStep: 1,
      profileVerified: false,
      agentMode: 'assisted' as const,
      agentState: 'paused' as const,
      emergencyStopped: false,
      subscriptionTier: 'free' as const,
      maxDailyApplications: 5,
      maxWeeklyApplications: 25,
      followUpDaysFirst: 7,
      followUpDaysSecond: 14,
      emailAutoReplyCategories: [] as string[],
      lastAgentRunAt: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, initialProfile);
    await writeAuditLog(params.uid, 'account_initialized', params.email, 'Created JOBORA AI user workspace');
    return initialProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function updateUserProfileFields(
  uid: string,
  fields: Partial<Omit<UserProfile, 'uid' | 'email' | 'createdAt' | 'updatedAt'>>
) {
  const ref = doc(db, 'users', uid);
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    for (const [k, v] of Object.entries(fields)) {
      if (v !== undefined) {
        if (typeof v === 'string') {
          clean[k] = k === 'summary' ? v.slice(0, 2000) : v.slice(0, 300);
        } else {
          clean[k] = v;
        }
      }
    }
    await updateDoc(ref, clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function writeAuditLog(
  uid: string,
  action: string,
  actor: string,
  details: string
) {
  const id = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const ref = doc(db, 'users', uid, 'auditLogs', id);
  try {
    await setDoc(ref, {
      ownerId: uid,
      action: clamp(action, 120),
      actor: clamp(actor, 120),
      details: clamp(details, 1000),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/auditLogs/${id}`);
  }
}

export async function createNotificationIfNew(
  uid: string,
  params: { eventType: string; title: string; message: string; dedupeKey: string }
) {
  const id = toFirestoreSafeId(`notif_${params.dedupeKey}`);
  const ref = doc(db, 'users', uid, 'notifications', id);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) return;
    await setDoc(ref, {
      ownerId: uid,
      eventType: clamp(params.eventType, 80),
      title: clamp(params.title, 160),
      message: clamp(params.message, 600),
      dedupeKey: clamp(params.dedupeKey, 160),
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/notifications/${id}`);
  }
}

export async function markNotificationRead(uid: string, notifId: string) {
  const ref = doc(db, 'users', uid, 'notifications', notifId);
  try {
    await updateDoc(ref, { read: true, updatedAt: serverTimestamp() });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/notifications/${notifId}`);
  }
}

export async function upsertKnowledgeItem(
  uid: string,
  item: Omit<KnowledgeItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const id = item.id ? toFirestoreSafeId(item.id) : `know_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const ref = doc(db, 'users', uid, 'knowledge', id);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        itemType: item.itemType,
        title: clamp(item.title, 200),
        organization: clamp(item.organization, 200),
        period: clamp(item.period, 100),
        description: clamp(item.description, 2500),
        verificationStatus: item.verificationStatus,
        source: clamp(item.source, 120),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        itemType: item.itemType,
        title: clamp(item.title, 200),
        organization: clamp(item.organization, 200),
        period: clamp(item.period, 100),
        description: clamp(item.description, 2500),
        verificationStatus: item.verificationStatus,
        source: clamp(item.source, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/knowledge/${id}`);
  }
}

export async function deleteSubcollectionDoc(uid: string, subcol: string, docId: string) {
  const ref = doc(db, 'users', uid, subcol, docId);
  try {
    await deleteDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/${subcol}/${docId}`);
  }
}

export async function saveCareerTrack(
  uid: string,
  track: Omit<CareerTrack, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const id = track.id ? toFirestoreSafeId(track.id) : `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const ref = doc(db, 'users', uid, 'tracks', id);
  try {
    const payload = {
      name: clamp(track.name, 120),
      desiredTitles: (track.desiredTitles || []).slice(0, 20).map((s) => s.slice(0, 100)),
      requiredSkills: (track.requiredSkills || []).slice(0, 40).map((s) => s.slice(0, 80)),
      preferredCountries: (track.preferredCountries || ['Remote']).slice(0, 25).map((s) => s.slice(0, 80)),
      excludedEmployers: (track.excludedEmployers || []).slice(0, 50).map((s) => s.slice(0, 100)),
      remotePreference: track.remotePreference,
      employmentTypes: (track.employmentTypes || ['Full-time']).slice(0, 10),
      visaSponsorshipPreference: track.visaSponsorshipPreference,
      minSalary: Number(track.minSalary ?? 0),
      currency: clamp(track.currency || 'USD', 10),
      maxDailyApplications: Math.min(100, Math.max(1, Number(track.maxDailyApplications ?? 5))),
      isPaused: Boolean(track.isPaused),
      updatedAt: serverTimestamp(),
    };
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ...payload,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/tracks/${id}`);
  }
}

export async function saveMasterCv(
  uid: string,
  cv: Omit<MasterCv, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = `cv_${Date.now()}`;
  const ref = doc(db, 'users', uid, 'masterCvs', id);
  try {
    await setDoc(ref, {
      ownerId: uid,
      fileName: clamp(cv.fileName, 255),
      mimeType: clamp(cv.mimeType, 120),
      sizeBytes: Math.min(20000000, Math.max(0, cv.sizeBytes)),
      extractedText: clamp(cv.extractedText, 35000),
      extractionStatus: cv.extractionStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/masterCvs/${id}`);
  }
}

export async function upsertDiscoveredJob(
  uid: string,
  job: Omit<DiscoveredJob, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = toFirestoreSafeId(`job_${job.fingerprint}`);
  const ref = doc(db, 'users', uid, 'jobs', id);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        matchScore: Math.min(100, Math.max(0, Math.round(job.matchScore))),
        matchCategory: job.matchCategory,
        matchExplanation: clamp(job.matchExplanation, 2000),
        matchingSkills: (job.matchingSkills || []).slice(0, 40),
        missingSkills: (job.missingSkills || []).slice(0, 40),
        riskFlag: job.riskFlag,
        sponsorshipStatus: job.sponsorshipStatus,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        fingerprint: clamp(job.fingerprint, 200),
        title: clamp(job.title, 220),
        company: clamp(job.company, 180),
        location: clamp(job.location, 160),
        country: clamp(job.country, 80),
        remoteScope: job.remoteScope ?? 'international_remote',
        employmentType: clamp(job.employmentType || 'Full-time', 60),
        salaryText: clamp(job.salaryText || 'Not specified', 120),
        source: clamp(job.source, 80),
        applicationUrl: clamp(job.applicationUrl, 500),
        description: clamp(job.description, 15000),
        requiredSkills: (job.requiredSkills || []).slice(0, 40),
        sponsorshipStatus: job.sponsorshipStatus,
        riskFlag: job.riskFlag,
        matchScore: Math.min(100, Math.max(0, Math.round(job.matchScore))),
        matchCategory: job.matchCategory,
        matchExplanation: clamp(job.matchExplanation, 2000),
        matchingSkills: (job.matchingSkills || []).slice(0, 40),
        missingSkills: (job.missingSkills || []).slice(0, 40),
        discoveredAt: clamp(job.discoveredAt || new Date().toISOString(), 64),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/jobs/${id}`);
  }
}

export async function createOrUpdateApplication(
  uid: string,
  app: Omit<JobApplication, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const id = app.id ? toFirestoreSafeId(app.id) : `app_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const ref = doc(db, 'users', uid, 'applications', id);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        stage: app.stage,
        submissionStatus: app.submissionStatus,
        confirmationReference: clamp(app.confirmationReference, 250),
        submissionEvidence: clamp(app.submissionEvidence, 1000),
        appliedAt: clamp(app.appliedAt, 64),
        cvDocumentId: clamp(app.cvDocumentId, 128),
        coverLetterId: clamp(app.coverLetterId, 128),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        jobId: clamp(app.jobId, 128),
        company: clamp(app.company, 180),
        jobTitle: clamp(app.jobTitle, 220),
        source: clamp(app.source, 80),
        applicationUrl: clamp(app.applicationUrl, 500),
        country: clamp(app.country, 80),
        matchScore: Math.min(100, Math.max(0, Math.round(app.matchScore ?? 0))),
        stage: app.stage,
        modeUsed: app.modeUsed,
        cvDocumentId: clamp(app.cvDocumentId, 128),
        coverLetterId: clamp(app.coverLetterId, 128),
        submissionStatus: app.submissionStatus,
        confirmationReference: clamp(app.confirmationReference, 250),
        submissionEvidence: clamp(app.submissionEvidence, 1000),
        appliedAt: clamp(app.appliedAt, 64),
        nextFollowUpAt: clamp(app.nextFollowUpAt, 64),
        followUpCount: Math.min(20, Math.max(0, app.followUpCount)),
        followUpStopped: Boolean(app.followUpStopped),
        notes: clamp(app.notes, 2000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/applications/${id}`);
  }
}

export async function updateApplicationFollowUp(
  uid: string,
  appId: string,
  data: { nextFollowUpAt: string; followUpCount: number; followUpStopped: boolean; notes: string }
) {
  const ref = doc(db, 'users', uid, 'applications', appId);
  try {
    await updateDoc(ref, {
      nextFollowUpAt: clamp(data.nextFollowUpAt, 64),
      followUpCount: Math.min(20, Math.max(0, data.followUpCount)),
      followUpStopped: Boolean(data.followUpStopped),
      notes: clamp(data.notes, 2000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/applications/${appId}`);
  }
}

export async function saveGeneratedDocument(
  uid: string,
  docData: Omit<GeneratedDocument, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const id = docData.id ? toFirestoreSafeId(docData.id) : `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const ref = doc(db, 'users', uid, 'documents', id);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        title: clamp(docData.title, 220),
        template: clamp(docData.template, 80),
        contentMarkdown: clamp(docData.contentMarkdown, 25000),
        structuredJson: clamp(docData.structuredJson, 25000),
        qualityNotes: clamp(docData.qualityNotes, 1500),
        version: Math.min(1000, Math.max(1, docData.version)),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        kind: docData.kind,
        title: clamp(docData.title, 220),
        template: clamp(docData.template, 80),
        jobId: clamp(docData.jobId, 128),
        company: clamp(docData.company, 180),
        jobTitle: clamp(docData.jobTitle, 220),
        contentMarkdown: clamp(docData.contentMarkdown, 25000),
        structuredJson: clamp(docData.structuredJson, 25000),
        qualityNotes: clamp(docData.qualityNotes, 1500),
        version: Math.min(1000, Math.max(1, docData.version)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/documents/${id}`);
  }
}

export async function upsertEmailRecord(
  uid: string,
  email: Omit<EmailRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = toFirestoreSafeId(`mail_${email.gmailMessageId}`);
  const ref = doc(db, 'users', uid, 'emails', id);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        category: email.category,
        linkedApplicationId: clamp(email.linkedApplicationId, 128),
        suggestedReply: clamp(email.suggestedReply, 5000),
        replyStatus: email.replyStatus,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        gmailMessageId: clamp(email.gmailMessageId, 180),
        threadId: clamp(email.threadId, 180),
        fromAddress: clamp(email.fromAddress, 320),
        subject: clamp(email.subject, 300),
        snippet: clamp(email.snippet, 2000),
        receivedAt: clamp(email.receivedAt, 64),
        category: email.category,
        linkedApplicationId: clamp(email.linkedApplicationId, 128),
        suggestedReply: clamp(email.suggestedReply, 5000),
        replyStatus: email.replyStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/emails/${id}`);
  }
}

export async function saveInterviewRecord(
  uid: string,
  interview: Omit<InterviewRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const id = interview.id ? toFirestoreSafeId(interview.id) : `int_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const ref = doc(db, 'users', uid, 'interviews', id);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        scheduledAt: clamp(interview.scheduledAt, 64),
        timezone: clamp(interview.timezone, 64),
        format: interview.format,
        meetingLink: clamp(interview.meetingLink, 500),
        interviewer: clamp(interview.interviewer, 180),
        calendarEventId: clamp(interview.calendarEventId, 200),
        prepBriefing: clamp(interview.prepBriefing, 20000),
        mockFeedbackSummary: clamp(interview.mockFeedbackSummary, 8000),
        status: interview.status,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        applicationId: clamp(interview.applicationId, 128),
        company: clamp(interview.company, 180),
        jobTitle: clamp(interview.jobTitle, 220),
        scheduledAt: clamp(interview.scheduledAt, 64),
        timezone: clamp(interview.timezone || 'UTC', 64),
        format: interview.format,
        meetingLink: clamp(interview.meetingLink, 500),
        interviewer: clamp(interview.interviewer, 180),
        calendarEventId: clamp(interview.calendarEventId, 200),
        prepBriefing: clamp(interview.prepBriefing, 20000),
        mockFeedbackSummary: clamp(interview.mockFeedbackSummary, 8000),
        status: interview.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/interviews/${id}`);
  }
}

export async function createAgentTask(
  uid: string,
  task: Omit<AgentTask, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = `tsk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const ref = doc(db, 'users', uid, 'agentTasks', id);
  try {
    await setDoc(ref, {
      ownerId: uid,
      taskType: task.taskType,
      status: task.status,
      targetTitle: clamp(task.targetTitle, 220),
      summary: clamp(task.summary, 1000),
      errorMessage: clamp(task.errorMessage, 1000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/agentTasks/${id}`);
  }
}

export async function updateAgentTaskStatus(
  uid: string,
  taskId: string,
  status: AgentTask['status'],
  summary: string,
  errorMessage = ''
) {
  const ref = doc(db, 'users', uid, 'agentTasks', taskId);
  try {
    await updateDoc(ref, {
      status,
      summary: clamp(summary, 1000),
      errorMessage: clamp(errorMessage, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/agentTasks/${taskId}`);
  }
}

export async function cancelAllPendingAgentTasks(uid: string) {
  const colRef = collection(db, 'users', uid, 'agentTasks');
  try {
    const q = query(colRef, where('ownerId', '==', uid));
    const snap = await getDocs(q);
    const batch = writeBatch(db);
    let count = 0;
    snap.forEach((docSnap) => {
      const data = docSnap.data() as AgentTask;
      if (data.status === 'pending' || data.status === 'running' || data.status === 'awaiting_authorization') {
        batch.update(docSnap.ref, {
          status: 'cancelled',
          summary: 'Cancelled via Emergency Stop',
          updatedAt: serverTimestamp(),
        });
        count++;
      }
    });
    if (count > 0) {
      await batch.commit();
    }
    return count;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/agentTasks`);
  }
}

export function subscribeUserCollection<T>(
  uid: string,
  subcol: string,
  onData: (rows: T[]) => void,
  maxItems = 100
) {
  const q = query(
    collection(db, 'users', uid, subcol),
    where('ownerId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(maxItems)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
      onData(items);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, `users/${uid}/${subcol}`);
    }
  );
}

export function subscribeUserProfile(uid: string, onData: (profile: UserProfile | null) => void) {
  const ref = doc(db, 'users', uid);
  return onSnapshot(
    ref,
    (snap) => {
      onData(snap.exists() ? (snap.data() as UserProfile) : null);
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, `users/${uid}`);
    }
  );
}

export async function getPlatformConfig(): Promise<PlatformConfig> {
  const ref = doc(db, 'platformConfig', 'default');
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) return snap.data() as PlatformConfig;
  } catch {
    // fallback defaults if not yet initialized by admin
  }
  return {
    freeMonthlyCvLimit: 5,
    proMonthlyPriceUsd: 24,
    autopilotMonthlyPriceUsd: 59,
    proMonthlyPriceNgn: 38000,
    autopilotMonthlyPriceNgn: 92000,
    defaultAiProvider: 'gemini',
    enabledSources: ['RemoteOK', 'Arbeitnow', 'Remotive', 'Jobicy', 'Greenhouse', 'Lever'],
  };
}

export async function savePlatformConfig(config: Omit<PlatformConfig, 'updatedAt'>) {
  const ref = doc(db, 'platformConfig', 'default');
  try {
    await setDoc(ref, {
      ...config,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'platformConfig/default');
  }
}

export async function deleteAllUserWorkspaceData(uid: string) {
  const subcols = [
    'knowledge',
    'tracks',
    'masterCvs',
    'jobs',
    'applications',
    'documents',
    'emails',
    'interviews',
    'agentTasks',
    'notifications',
  ];
  for (const subcol of subcols) {
    const q = query(collection(db, 'users', uid, subcol), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    const batch = writeBatch(db);
    snap.forEach((d) => batch.delete(d.ref));
    if (!snap.empty) {
      await batch.commit();
    }
  }
  await deleteDoc(doc(db, 'users', uid));
}
