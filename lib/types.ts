export type AgentMode = 'manual' | 'assisted' | 'autopilot';
export type AgentState =
  | 'active'
  | 'paused'
  | 'searching'
  | 'evaluating'
  | 'preparing'
  | 'waiting_authorization';

export type SubscriptionTier = 'free' | 'pro' | 'autopilot';

export type KnowledgeItemType =
  | 'experience'
  | 'education'
  | 'skill'
  | 'certification'
  | 'project'
  | 'achievement'
  | 'language'
  | 'reference';

export type VerificationStatus =
  | 'verified'
  | 'user_confirmed'
  | 'imported_unverified'
  | 'user_corrected'
  | 'expired';

export type SponsorshipStatus =
  | 'confirmed'
  | 'explicitly_stated'
  | 'not_specified'
  | 'unverified'
  | 'not_offered';

export type JobRiskFlag =
  | 'verified_source'
  | 'incomplete_details'
  | 'suspicious'
  | 'expired';

export type MatchCategory =
  | 'Excellent match'
  | 'Strong match'
  | 'Moderate match'
  | 'Weak match'
  | 'Not eligible'
  | 'Pending';

export type ApplicationStage =
  | 'Discovered'
  | 'Evaluating'
  | 'Qualified'
  | 'Preparing Application'
  | 'Ready for Submission'
  | 'Submitted'
  | 'Acknowledged'
  | 'Under Review'
  | 'Interview Invited'
  | 'Assessment'
  | 'Second Interview'
  | 'Final Interview'
  | 'Offer Received'
  | 'Rejected'
  | 'Withdrawn'
  | 'Closed';

export type SubmissionStatus =
  | 'not_submitted'
  | 'awaiting_approval'
  | 'verified_submitted'
  | 'submission_status_unknown'
  | 'failed';

export type EmailCategory =
  | 'Application Acknowledgement'
  | 'Interview Invitation'
  | 'Technical Assessment'
  | 'Rejection'
  | 'Job Offer'
  | 'Recruiter Enquiry'
  | 'Document Request'
  | 'Follow-up Response'
  | 'Newsletter'
  | 'Spam/Suspicious';

export type CvTemplateId =
  | 'modern_professional'
  | 'minimal_ats'
  | 'executive'
  | 'technology'
  | 'data_analytics'
  | 'academic_research'
  | 'graduate_entry'
  | 'international_professional';

export interface UserProfile {
  uid: string;
  email: string;
  fullName: string;
  phone?: string;
  country?: string;
  city?: string;
  headline?: string;
  summary?: string;
  linkedinUrl?: string;
  githubUrl?: string;
  portfolioUrl?: string;
  timezone?: string;
  theme?: 'light' | 'dark';
  onboardingCompleted: boolean;
  onboardingStep?: number;
  profileVerified: boolean;
  agentMode: AgentMode;
  agentState: AgentState;
  emergencyStopped: boolean;
  subscriptionTier: SubscriptionTier;
  maxDailyApplications?: number;
  maxWeeklyApplications?: number;
  followUpDaysFirst?: number;
  followUpDaysSecond?: number;
  emailAutoReplyCategories?: string[];
  lastAgentRunAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface KnowledgeItem {
  id: string;
  ownerId: string;
  itemType: KnowledgeItemType;
  title: string;
  organization?: string;
  period?: string;
  description?: string;
  verificationStatus: VerificationStatus;
  source: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CareerTrack {
  id: string;
  ownerId: string;
  name: string;
  desiredTitles: string[];
  requiredSkills?: string[];
  preferredCountries: string[];
  excludedEmployers?: string[];
  remotePreference: 'remote_global' | 'remote_local' | 'hybrid' | 'onsite' | 'any';
  employmentTypes?: string[];
  visaSponsorshipPreference: 'required' | 'preferred' | 'not_needed';
  minSalary?: number;
  currency?: string;
  maxDailyApplications?: number;
  isPaused: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MasterCv {
  id: string;
  ownerId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  extractedText: string;
  extractionStatus: 'pending' | 'extracted' | 'verified' | 'failed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DiscoveredJob {
  id: string;
  ownerId: string;
  fingerprint: string;
  title: string;
  company: string;
  location?: string;
  country?: string;
  remoteScope?: 'international_remote' | 'country_remote' | 'hybrid' | 'onsite';
  employmentType?: string;
  salaryText?: string;
  source: string;
  applicationUrl: string;
  description?: string;
  requiredSkills?: string[];
  sponsorshipStatus: SponsorshipStatus;
  riskFlag: JobRiskFlag;
  matchScore: number;
  matchCategory: MatchCategory;
  matchExplanation?: string;
  matchingSkills?: string[];
  missingSkills?: string[];
  discoveredAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface JobApplication {
  id: string;
  ownerId: string;
  jobId?: string;
  company: string;
  jobTitle: string;
  source?: string;
  applicationUrl?: string;
  country?: string;
  matchScore?: number;
  stage: ApplicationStage;
  modeUsed: AgentMode;
  cvDocumentId?: string;
  coverLetterId?: string;
  submissionStatus: SubmissionStatus;
  confirmationReference?: string;
  submissionEvidence?: string;
  appliedAt?: string;
  nextFollowUpAt?: string;
  followUpCount: number;
  followUpStopped: boolean;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GeneratedDocument {
  id: string;
  ownerId: string;
  kind: 'cv' | 'cover_letter' | 'application_answer';
  title: string;
  template: string;
  jobId?: string;
  company?: string;
  jobTitle?: string;
  contentMarkdown: string;
  structuredJson?: string;
  qualityNotes?: string;
  version: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EmailRecord {
  id: string;
  ownerId: string;
  gmailMessageId: string;
  threadId?: string;
  fromAddress: string;
  subject: string;
  snippet?: string;
  receivedAt?: string;
  category: EmailCategory;
  linkedApplicationId?: string;
  suggestedReply?: string;
  replyStatus: 'none' | 'drafted' | 'sent';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InterviewRecord {
  id: string;
  ownerId: string;
  applicationId?: string;
  company: string;
  jobTitle: string;
  scheduledAt: string;
  timezone?: string;
  format: 'video' | 'phone' | 'onsite' | 'assessment';
  meetingLink?: string;
  interviewer?: string;
  calendarEventId?: string;
  prepBriefing?: string;
  mockFeedbackSummary?: string;
  status: 'scheduled' | 'completed' | 'cancelled';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AgentTask {
  id: string;
  ownerId: string;
  taskType:
    | 'discover_jobs'
    | 'match_jobs'
    | 'tailor_cv'
    | 'prepare_application'
    | 'sync_emails'
    | 'interview_prep'
    | 'follow_up';
  status:
    | 'pending'
    | 'running'
    | 'completed'
    | 'failed'
    | 'cancelled'
    | 'awaiting_authorization';
  targetTitle: string;
  summary: string;
  errorMessage?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AppNotification {
  id: string;
  ownerId: string;
  eventType: string;
  title: string;
  message: string;
  dedupeKey: string;
  read: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  ownerId: string;
  action: string;
  actor: string;
  details: string;
  createdAt?: unknown;
}

export interface PlatformConfig {
  freeMonthlyCvLimit: number;
  proMonthlyPriceUsd: number;
  autopilotMonthlyPriceUsd: number;
  proMonthlyPriceNgn?: number;
  autopilotMonthlyPriceNgn?: number;
  defaultAiProvider: 'gemini' | 'anthropic' | 'openai';
  enabledSources: string[];
  updatedAt?: unknown;
}

export interface MatchWeights {
  skills: number;
  experience: number;
  education: number;
  responsibilities: number;
  preferences: number;
  other: number;
}

export const DEFAULT_MATCH_WEIGHTS: MatchWeights = {
  skills: 30,
  experience: 25,
  education: 15,
  responsibilities: 15,
  preferences: 10,
  other: 5,
};
