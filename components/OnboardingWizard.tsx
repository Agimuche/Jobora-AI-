'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Upload,
  FileText,
  Sliders,
  Mail,
  Shield,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  updateUserProfileFields,
  upsertKnowledgeItem,
  saveCareerTrack,
  saveMasterCv,
  writeAuditLog,
} from '@/lib/firestore-service';
import { authorizeGoogleWorkspace, getFirebaseIdToken } from '@/lib/firebase-client';
import type { AgentMode, KnowledgeItemType, UserProfile } from '@/lib/types';

interface OnboardingWizardProps {
  profile: UserProfile;
  hasWorkspaceToken: boolean;
  onComplete: () => void;
}

interface DraftKnowledge {
  itemType: KnowledgeItemType;
  title: string;
  organization: string;
  period: string;
  description: string;
}

export function OnboardingWizard({
  profile,
  hasWorkspaceToken,
  onComplete,
}: OnboardingWizardProps) {
  const [step, setStep] = useState<number>(profile.onboardingStep || 1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1: Personal Info
  const [fullName, setFullName] = useState(profile.fullName || '');
  const [phone, setPhone] = useState(profile.phone || '');
  const [country, setCountry] = useState(profile.country || '');
  const [city, setCity] = useState(profile.city || '');
  const [headline, setHeadline] = useState(profile.headline || '');
  const [summary, setSummary] = useState(profile.summary || '');
  const [linkedinUrl, setLinkedinUrl] = useState(profile.linkedinUrl || '');
  const [githubUrl, setGithubUrl] = useState(profile.githubUrl || '');
  const [portfolioUrl, setPortfolioUrl] = useState(profile.portfolioUrl || '');

  // Step 2 & 3: Master CV & Extracted Knowledge
  const [cvTextInput, setCvTextInput] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [extractedItems, setExtractedItems] = useState<DraftKnowledge[]>([]);
  const [cvUploadedName, setCvUploadedName] = useState('');

  // Step 4: Additional supporting credential
  const [extraTitle, setExtraTitle] = useState('');
  const [extraOrg, setExtraOrg] = useState('');
  const [extraType, setExtraType] = useState<KnowledgeItemType>('certification');

  // Step 5: Career Track
  const [trackName, setTrackName] = useState('Primary Career Track');
  const [desiredTitles, setDesiredTitles] = useState('Software Engineer, Full Stack Developer');
  const [preferredCountries, setPreferredCountries] = useState('United Kingdom, Canada, Germany, Remote');
  const [remotePref, setRemotePref] = useState<'remote_global' | 'remote_local' | 'hybrid' | 'onsite' | 'any'>('remote_global');
  const [visaPref, setVisaPref] = useState<'required' | 'preferred' | 'not_needed'>('preferred');
  const [minSalary, setMinSalary] = useState('50000');
  const [currency, setCurrency] = useState('USD');

  // Step 6: Workspace Auth
  const [workspaceConnected, setWorkspaceConnected] = useState(hasWorkspaceToken);

  // Step 7: Operating Mode
  const [agentMode, setAgentMode] = useState<AgentMode>(profile.agentMode || 'assisted');
  const [maxDaily, setMaxDaily] = useState(profile.maxDailyApplications ?? 5);
  const [consentChecked, setConsentChecked] = useState(false);

  const handleCvFileUpload = async (file: File) => {
    setError(null);
    setExtracting(true);
    try {
      const token = await getFirebaseIdToken();
      if (!token) throw new Error('Authentication expired.');
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/cv/extract', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Extraction failed');

      setCvUploadedName(file.name);
      if (data.personal) {
        if (data.personal.fullName) setFullName(data.personal.fullName);
        if (data.personal.phone) setPhone(data.personal.phone);
        if (data.personal.country) setCountry(data.personal.country);
        if (data.personal.city) setCity(data.personal.city);
        if (data.personal.headline) setHeadline(data.personal.headline);
        if (data.personal.summary) setSummary(data.personal.summary);
        if (data.personal.linkedinUrl) setLinkedinUrl(data.personal.linkedinUrl);
        if (data.personal.githubUrl) setGithubUrl(data.personal.githubUrl);
        if (data.personal.portfolioUrl) setPortfolioUrl(data.personal.portfolioUrl);
      }
      setExtractedItems(data.knowledgeItems || []);
      await saveMasterCv(profile.uid, {
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        extractedText: data.extractedText || '',
        extractionStatus: 'extracted',
      });
      setStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse CV.');
    } finally {
      setExtracting(false);
    }
  };

  const handleCvTextExtract = async () => {
    if (cvTextInput.trim().length < 20) {
      setError('Please paste at least 20 characters of CV text or upload a file.');
      return;
    }
    setError(null);
    setExtracting(true);
    try {
      const token = await getFirebaseIdToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await fetch('/api/cv/extract', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: cvTextInput, fileName: 'pasted-cv.txt' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Extraction failed');

      setCvUploadedName('pasted-cv.txt');
      if (data.personal) {
        if (data.personal.headline && !headline) setHeadline(data.personal.headline);
        if (data.personal.summary && !summary) setSummary(data.personal.summary);
      }
      setExtractedItems(data.knowledgeItems || []);
      await saveMasterCv(profile.uid, {
        fileName: 'pasted-cv.txt',
        mimeType: 'text/plain',
        sizeBytes: cvTextInput.length,
        extractedText: data.extractedText || cvTextInput,
        extractionStatus: 'extracted',
      });
      setStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze pasted CV.');
    } finally {
      setExtracting(false);
    }
  };

  const saveStepAndAdvance = async (nextStep: number) => {
    setError(null);
    setSaving(true);
    try {
      if (step === 1) {
        await updateUserProfileFields(profile.uid, {
          fullName: fullName.trim() || profile.fullName,
          phone,
          country,
          city,
          headline,
          summary,
          linkedinUrl,
          githubUrl,
          portfolioUrl,
          onboardingStep: nextStep,
        });
      } else if (step === 3) {
        for (const item of extractedItems) {
          if (!item.title.trim()) continue;
          await upsertKnowledgeItem(profile.uid, {
            itemType: item.itemType,
            title: item.title,
            organization: item.organization,
            period: item.period,
            description: item.description,
            verificationStatus: 'user_confirmed',
            source: cvUploadedName || 'onboarding_review',
          });
        }
        await updateUserProfileFields(profile.uid, {
          profileVerified: true,
          onboardingStep: nextStep,
        });
      } else if (step === 5) {
        await saveCareerTrack(profile.uid, {
          name: trackName.trim() || 'Primary Career Track',
          desiredTitles: desiredTitles
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          requiredSkills: extractedItems
            .filter((i) => i.itemType === 'skill')
            .map((i) => i.title)
            .slice(0, 20),
          preferredCountries: preferredCountries
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          excludedEmployers: [],
          remotePreference: remotePref,
          employmentTypes: ['Full-time'],
          visaSponsorshipPreference: visaPref,
          minSalary: Number(minSalary) || 0,
          currency,
          maxDailyApplications: maxDaily,
          isPaused: false,
        });
        await updateUserProfileFields(profile.uid, { onboardingStep: nextStep });
      } else {
        await updateUserProfileFields(profile.uid, { onboardingStep: nextStep });
      }
      setStep(nextStep);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save progress.');
    } finally {
      setSaving(false);
    }
  };

  const handleActivate = async () => {
    if (!consentChecked) {
      setError('Please confirm authorization & data processing terms before activating.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateUserProfileFields(profile.uid, {
        agentMode,
        agentState: agentMode === 'manual' ? 'paused' : 'active',
        maxDailyApplications: maxDaily,
      });
      await updateUserProfileFields(profile.uid, {
        onboardingCompleted: true,
        onboardingStep: 8,
        profileVerified: true,
      });
      await writeAuditLog(
        profile.uid,
        'onboarding_completed',
        profile.email,
        `Activated JOBORA AI in ${agentMode} mode`
      );
      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Activation failed.');
    } finally {
      setSaving(false);
    }
  };

  const stepsMeta = [
    '1. Profile',
    '2. Master CV',
    '3. Verify Facts',
    '4. Credentials',
    '5. Career Track',
    '6. Email & Cal',
    '7. Mode',
    '8. Activate',
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1220] py-10 px-6">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">JOBORA AI Setup</p>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
              Configure Your Autonomous Career Agent
            </h1>
          </div>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Step {step} / 8
          </span>
        </div>

        {/* Step Bar */}
        <div className="grid grid-cols-4 md:grid-cols-8 gap-2 mb-8">
          {stepsMeta.map((label, idx) => {
            const num = idx + 1;
            const active = num === step;
            const done = num < step;
            return (
              <button
                key={label}
                type="button"
                onClick={() => num <= step && setStep(num)}
                className={`px-2 py-2 rounded-lg text-xs font-medium text-left truncate transition-colors ${
                  active
                    ? 'bg-blue-600 text-white'
                    : done
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
                    : 'bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-800'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 md:p-8">
          {error && (
            <div className="mb-5 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Personal &amp; Contact Profile
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Used to populate verified application forms and CV headers.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <label className="block">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Full Name</span>
                  <input
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Telephone</span>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+44 7700 900077"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Country</span>
                  <input
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="Nigeria / United Kingdom"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">City</span>
                  <input
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Lagos / London"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block md:col-span-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Current Professional Title</span>
                  <input
                    value={headline}
                    onChange={(e) => setHeadline(e.target.value)}
                    placeholder="Senior Full-Stack Software Engineer"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">LinkedIn URL</span>
                  <input
                    value={linkedinUrl}
                    onChange={(e) => setLinkedinUrl(e.target.value)}
                    placeholder="https://linkedin.com/in/..."
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">GitHub / Portfolio URL</span>
                  <input
                    value={githubUrl}
                    onChange={(e) => setGithubUrl(e.target.value)}
                    placeholder="https://github.com/..."
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block md:col-span-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Professional Summary</span>
                  <textarea
                    rows={3}
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    placeholder="Concise overview of your verified career background..."
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </label>
              </div>
              <div className="pt-4 flex justify-end">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveStepAndAdvance(2)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-60"
                >
                  Save &amp; Continue
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Upload Master CV (PDF, DOCX, TXT or Scanned Image)
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                JOBORA AI extracts structured employment history, education, skills, and achievements using OCR and document parsing. You will review every item in the next step.
              </p>

              <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-8 cursor-pointer hover:border-blue-500 transition-colors">
                {extracting ? (
                  <div className="flex flex-col items-center gap-2 text-blue-600 dark:text-blue-400">
                    <Loader2 className="w-7 h-7 animate-spin" />
                    <span className="text-sm font-medium">Extracting &amp; structuring Master CV...</span>
                  </div>
                ) : (
                  <>
                    <Upload className="w-7 h-7 text-slate-400 mb-2" />
                    <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                      Click to upload PDF, DOCX, TXT, or scanned CV image
                    </span>
                    <span className="text-xs text-slate-500 mt-1">Maximum 10 MB · Zero fabrication</span>
                  </>
                )}
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,.md,image/*"
                  className="hidden"
                  disabled={extracting}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleCvFileUpload(f);
                  }}
                />
              </label>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Or paste CV plain text directly
                </label>
                <textarea
                  rows={5}
                  value={cvTextInput}
                  onChange={(e) => setCvTextInput(e.target.value)}
                  placeholder="Paste your CV text here to extract structured experience, education, and skills..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
                <div className="mt-3 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm"
                  >
                    <ArrowLeft className="w-4 h-4" /> Back
                  </button>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="px-4 py-2 rounded-lg text-sm text-slate-600 dark:text-slate-300 hover:underline"
                    >
                      Enter manually
                    </button>
                    <button
                      type="button"
                      disabled={extracting}
                      onClick={handleCvTextExtract}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-60"
                    >
                      Extract &amp; Review
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    Verify Extracted Professional Knowledge
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Confirm or edit extracted records before JOBORA uses them for applications.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setExtractedItems((prev) => [
                      ...prev,
                      {
                        itemType: 'experience',
                        title: '',
                        organization: '',
                        period: '',
                        description: '',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Record
                </button>
              </div>

              <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                {extractedItems.length === 0 && (
                  <div className="p-6 text-center border border-slate-200 dark:border-slate-800 rounded-lg text-sm text-slate-500">
                    No extracted records yet. Click &ldquo;Add Record&rdquo; to add your first role, skill, or degree.
                  </div>
                )}
                {extractedItems.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <select
                        value={item.itemType}
                        onChange={(e) => {
                          const next = [...extractedItems];
                          next[idx] = { ...next[idx], itemType: e.target.value as KnowledgeItemType };
                          setExtractedItems(next);
                        }}
                        className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                      >
                        <option value="experience">Experience</option>
                        <option value="education">Education</option>
                        <option value="skill">Skill</option>
                        <option value="certification">Certification</option>
                        <option value="project">Project</option>
                        <option value="achievement">Achievement</option>
                        <option value="language">Language</option>
                      </select>
                      <input
                        value={item.title}
                        placeholder="Title / Skill / Degree"
                        onChange={(e) => {
                          const next = [...extractedItems];
                          next[idx] = { ...next[idx], title: e.target.value };
                          setExtractedItems(next);
                        }}
                        className="flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setExtractedItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-slate-400 hover:text-red-500"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <input
                        value={item.organization}
                        placeholder="Organization / Institution"
                        onChange={(e) => {
                          const next = [...extractedItems];
                          next[idx] = { ...next[idx], organization: e.target.value };
                          setExtractedItems(next);
                        }}
                        className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs"
                      />
                      <input
                        value={item.period}
                        placeholder="Dates (e.g. 2022 - Present)"
                        onChange={(e) => {
                          const next = [...extractedItems];
                          next[idx] = { ...next[idx], period: e.target.value };
                          setExtractedItems(next);
                        }}
                        className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs"
                      />
                    </div>
                    <textarea
                      rows={2}
                      value={item.description}
                      placeholder="Verified responsibilities or measurable achievements"
                      onChange={(e) => {
                        const next = [...extractedItems];
                        next[idx] = { ...next[idx], description: e.target.value };
                        setExtractedItems(next);
                      }}
                      className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs"
                    />
                  </div>
                ))}
              </div>

              <div className="pt-4 flex justify-between">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm"
                >
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveStepAndAdvance(4)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-60"
                >
                  Confirm &amp; Continue
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <FileText className="w-6 h-6 text-blue-600 dark:text-blue-400" />
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Additional Supporting Credentials (Optional)
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Add any professional licences, publications, or key certifications to include in your verified knowledge base.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <select
                  value={extraType}
                  onChange={(e) => setExtraType(e.target.value as KnowledgeItemType)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                >
                  <option value="certification">Certification / Licence</option>
                  <option value="project">Portfolio Project</option>
                  <option value="language">Language Proficiency</option>
                  <option value="reference">Professional Reference</option>
                </select>
                <input
                  value={extraTitle}
                  onChange={(e) => setExtraTitle(e.target.value)}
                  placeholder="Credential Title"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
                <input
                  value={extraOrg}
                  onChange={(e) => setExtraOrg(e.target.value)}
                  placeholder="Issuing Body"
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div className="pt-4 flex justify-between">
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm"
                >
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    if (extraTitle.trim()) {
                      await upsertKnowledgeItem(profile.uid, {
                        itemType: extraType,
                        title: extraTitle.trim(),
                        organization: extraOrg.trim(),
                        period: '',
                        description: 'User-supplied supporting credential',
                        verificationStatus: 'user_confirmed',
                        source: 'onboarding_step4',
                      });
                    }
                    await saveStepAndAdvance(5);
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
                >
                  Continue
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <Sliders className="w-6 h-6 text-blue-600 dark:text-blue-400" />
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Configure Primary Career Track &amp; Global Preferences
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Track Name</span>
                  <input
                    value={trackName}
                    onChange={(e) => setTrackName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Desired Job Titles (comma-separated)</span>
                  <input
                    value={desiredTitles}
                    onChange={(e) => setDesiredTitles(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Target Countries / Regions</span>
                  <input
                    value={preferredCountries}
                    onChange={(e) => setPreferredCountries(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Remote &amp; Work Mode</span>
                  <select
                    value={remotePref}
                    onChange={(e) => setRemotePref(e.target.value as typeof remotePref)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    <option value="remote_global">International Remote (Global)</option>
                    <option value="remote_local">Remote (Country Restricted)</option>
                    <option value="hybrid">Hybrid</option>
                    <option value="onsite">Onsite</option>
                    <option value="any">Any Mode</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Visa Sponsorship Preference</span>
                  <select
                    value={visaPref}
                    onChange={(e) => setVisaPref(e.target.value as typeof visaPref)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                  >
                    <option value="preferred">Visa Sponsorship Preferred</option>
                    <option value="required">Visa Sponsorship Required</option>
                    <option value="not_needed">No Sponsorship Needed</option>
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Min Salary</span>
                    <input
                      type="number"
                      value={minSalary}
                      onChange={(e) => setMinSalary(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Currency</span>
                    <input
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </label>
                </div>
              </div>
              <div className="pt-4 flex justify-between">
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm"
                >
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveStepAndAdvance(6)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
                >
                  Save Track &amp; Continue
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {step === 6 && (
            <div className="space-y-4">
              <Mail className="w-6 h-6 text-blue-600 dark:text-blue-400" />
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Connect Gmail &amp; Google Calendar
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Grant OAuth 2.0 access so JOBORA AI can classify recruitment messages, detect interview invitations, and create Calendar reminders with your explicit approval.
              </p>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    Google Workspace (Gmail &amp; Calendar)
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {workspaceConnected
                      ? 'Connected in this session — ready to sync recruitment emails and events.'
                      : 'Authorize via secure Google OAuth popup (in-memory session token).'}
                  </p>
                </div>
                {workspaceConnected ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" /> Connected
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      const token = await authorizeGoogleWorkspace();
                      if (token) setWorkspaceConnected(true);
                    }}
                    className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium"
                  >
                    Connect Gmail &amp; Calendar
                  </button>
                )}
              </div>

              <div className="pt-4 flex justify-between">
                <button
                  type="button"
                  onClick={() => setStep(5)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm"
                >
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button
                  type="button"
                  onClick={() => saveStepAndAdvance(7)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
                >
                  Continue
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {step === 7 && (
            <div className="space-y-4">
              <Shield className="w-6 h-6 text-blue-600 dark:text-blue-400" />
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Select Autonomous Operating Mode
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {(
                  [
                    {
                      id: 'manual',
                      title: 'Manual Mode',
                      desc: 'Discovers jobs and prepares tailored CVs/letters. You submit every application yourself.',
                    },
                    {
                      id: 'assisted',
                      title: 'Assisted Mode',
                      desc: 'Prepares full application packages and requests your confirmation before submission.',
                    },
                    {
                      id: 'autopilot',
                      title: 'Full Autopilot Mode',
                      desc: 'Operates continuously within your daily caps, pausing automatically for unknown questions or CAPTCHA.',
                    },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setAgentMode(mode.id)}
                    className={`p-4 rounded-xl border text-left transition-colors ${
                      agentMode === mode.id
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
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
              <label className="block max-w-xs pt-2">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Max Daily Applications Cap
                </span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={maxDaily}
                  onChange={(e) => setMaxDaily(Number(e.target.value) || 5)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums"
                />
              </label>

              <div className="pt-4 flex justify-between">
                <button
                  type="button"
                  onClick={() => setStep(6)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm"
                >
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button
                  type="button"
                  onClick={() => saveStepAndAdvance(8)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
                >
                  Review &amp; Activate
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {step === 8 && (
            <div className="space-y-5">
              <Sparkles className="w-6 h-6 text-blue-600 dark:text-blue-400" />
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Activate JOBORA AI
              </h2>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-sm">
                <div>
                  <span className="text-slate-500">Candidate:</span>{' '}
                  <strong className="text-slate-900 dark:text-white">{fullName || profile.email}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Career Track:</span>{' '}
                  <strong className="text-slate-900 dark:text-white">{trackName}</strong> ({desiredTitles})
                </div>
                <div>
                  <span className="text-slate-500">Operating Mode:</span>{' '}
                  <strong className="text-slate-900 dark:text-white capitalize">{agentMode}</strong> · Cap{' '}
                  <span className="font-mono tabular-nums">{maxDaily}/day</span>
                </div>
              </div>

              <label className="flex items-start gap-3 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span>
                  I authorize JOBORA AI (ZendaForge Technologies Limited) to process my verified career records under NDPA/GDPR protections, never fabricating experience or bypassing CAPTCHA/MFA controls, and requiring my explicit confirmation before sending emails or creating calendar events.
                </span>
              </label>

              <div className="pt-4 flex justify-between">
                <button
                  type="button"
                  onClick={() => setStep(7)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm"
                >
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleActivate}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-60"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  Activate Career Agent
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
