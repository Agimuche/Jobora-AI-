'use client';

import React, { useState } from 'react';
import Markdown from 'react-markdown';
import { FileDown, Sparkles, Loader2, CheckCircle2, History } from 'lucide-react';
import { getFirebaseIdToken } from '@/lib/firebase-client';
import { saveGeneratedDocument, writeAuditLog } from '@/lib/firestore-service';
import { exportMarkdownToDocx, exportMarkdownToPdf } from '@/lib/document-export';
import type {
  CvTemplateId,
  DiscoveredJob,
  GeneratedDocument,
  KnowledgeItem,
  UserProfile,
} from '@/lib/types';

interface CvStudioViewProps {
  mode: 'cv' | 'cover_letter';
  profile: UserProfile;
  knowledge: KnowledgeItem[];
  jobs: DiscoveredJob[];
  documents: GeneratedDocument[];
  initialJob?: DiscoveredJob | null;
}

const TEMPLATES: Array<{ id: CvTemplateId; label: string }> = [
  { id: 'modern_professional', label: 'Modern Professional' },
  { id: 'minimal_ats', label: 'Minimal ATS' },
  { id: 'executive', label: 'Executive' },
  { id: 'technology', label: 'Technology' },
  { id: 'data_analytics', label: 'Data & Analytics' },
  { id: 'academic_research', label: 'Academic & Research' },
  { id: 'graduate_entry', label: 'Graduate & Entry-Level' },
  { id: 'international_professional', label: 'International Professional' },
];

export function CvStudioView({
  mode,
  profile,
  knowledge,
  jobs,
  documents,
  initialJob,
}: CvStudioViewProps) {
  const [selectedJobId, setSelectedJobId] = useState(initialJob?.id || jobs[0]?.id || '');
  const [customTitle, setCustomTitle] = useState(initialJob?.title || '');
  const [customCompany, setCustomCompany] = useState(initialJob?.company || '');
  const [customDesc, setCustomDesc] = useState(initialJob?.description || '');
  const [template, setTemplate] = useState<CvTemplateId>('modern_professional');
  const [letterKind, setLetterKind] = useState<
    | 'cover_letter'
    | 'application_email'
    | 'motivation_letter'
    | 'statement_of_interest'
    | 'why_this_company'
    | 'why_hire_you'
    | 'salary_expectation'
    | 'relocation_statement'
  >('cover_letter');
  const [tone, setTone] = useState<'executive' | 'modern_tech' | 'academic' | 'concise'>('modern_tech');

  const [generating, setGenerating] = useState(false);
  const [activeDocTitle, setActiveDocTitle] = useState('');
  const [editableMarkdown, setEditableMarkdown] = useState('');
  const [qualityNotes, setQualityNotes] = useState('');
  const [editTab, setEditTab] = useState<'preview' | 'edit'>('preview');
  const [error, setError] = useState<string | null>(null);

  const selectedJob = jobs.find((j) => j.id === selectedJobId);
  const targetTitle = customTitle || selectedJob?.title || 'Software Engineer';
  const targetCompany = customCompany || selectedJob?.company || 'Target Employer';
  const targetDescription = customDesc || selectedJob?.description || targetTitle;

  const historyDocs = documents.filter((d) =>
    mode === 'cv' ? d.kind === 'cv' : d.kind !== 'cv'
  );

  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    try {
      const token = await getFirebaseIdToken();
      if (!token) throw new Error('Authentication required.');

      if (mode === 'cv') {
        const res = await fetch('/api/cv/tailor', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            template,
            profile: {
              fullName: profile.fullName,
              email: profile.email,
              phone: profile.phone,
              city: profile.city,
              country: profile.country,
              headline: profile.headline,
              summary: profile.summary,
              linkedinUrl: profile.linkedinUrl,
              githubUrl: profile.githubUrl,
              portfolioUrl: profile.portfolioUrl,
            },
            knowledgeItems: knowledge.map((k) => ({
              itemType: k.itemType,
              title: k.title,
              organization: k.organization,
              period: k.period,
              description: k.description,
              verificationStatus: k.verificationStatus,
            })),
            targetJob: {
              title: targetTitle,
              company: targetCompany,
              description: targetDescription,
            },
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'CV tailoring failed.');

        const qSummary = data.qualityChecks
          ? `ATS: ${data.qualityChecks.atsReadability} · Keywords: ${data.qualityChecks.keywordAlignment} · Dates: ${data.qualityChecks.dateConsistency}`
          : '';
        setActiveDocTitle(data.documentTitle || `${profile.fullName} — ${targetCompany} CV`);
        setEditableMarkdown(data.markdownCv || '');
        setQualityNotes(qSummary);

        await saveGeneratedDocument(profile.uid, {
          kind: 'cv',
          title: data.documentTitle || `${targetCompany} — ${targetTitle}`,
          template,
          jobId: selectedJob?.id,
          company: targetCompany,
          jobTitle: targetTitle,
          contentMarkdown: data.markdownCv || '',
          qualityNotes: qSummary,
          version: historyDocs.length + 1,
        });
        await writeAuditLog(
          profile.uid,
          'cv_generated',
          profile.email,
          `Tailored CV (${template}) for ${targetTitle} at ${targetCompany}`
        );
      } else {
        const res = await fetch('/api/cover-letter/generate', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            documentKind: letterKind,
            tone,
            profile: {
              fullName: profile.fullName,
              headline: profile.headline,
              city: profile.city,
              country: profile.country,
            },
            knowledgeItems: knowledge.map((k) => ({
              itemType: k.itemType,
              title: k.title,
              organization: k.organization,
              period: k.period,
              description: k.description,
              verificationStatus: k.verificationStatus,
            })),
            targetJob: {
              title: targetTitle,
              company: targetCompany,
              description: targetDescription,
            },
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Generation failed.');

        setActiveDocTitle(data.title);
        setEditableMarkdown(data.contentMarkdown);
        setQualityNotes(`Grounded in ${knowledge.length} verified profile records.`);

        await saveGeneratedDocument(profile.uid, {
          kind: letterKind === 'cover_letter' ? 'cover_letter' : 'application_answer',
          title: data.title,
          template: `${letterKind}:${tone}`,
          jobId: selectedJob?.id,
          company: targetCompany,
          jobTitle: targetTitle,
          contentMarkdown: data.contentMarkdown,
          qualityNotes: `Tone: ${tone}`,
          version: historyDocs.length + 1,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document generation error.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          {mode === 'cv' ? 'AI CV Studio' : 'Cover Letters & Screening Answers'}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
          {mode === 'cv'
            ? 'Tailor ATS-compatible CVs from your Verified Knowledge Base with PDF and DOCX export.'
            : 'Generate tailored cover letters, application emails, and employer-specific screening responses.'}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Controls */}
        <div className="lg:col-span-4 space-y-4">
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            {jobs.length > 0 && (
              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Target Discovered Vacancy
                </span>
                <select
                  value={selectedJobId}
                  onChange={(e) => {
                    setSelectedJobId(e.target.value);
                    const found = jobs.find((j) => j.id === e.target.value);
                    if (found) {
                      setCustomTitle(found.title);
                      setCustomCompany(found.company);
                      setCustomDesc(found.description || '');
                    }
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="">Custom target role</option>
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.title} — {j.company} ({j.matchScore}%)
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Role Title</span>
              <input
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="e.g. Senior Backend Engineer"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Company</span>
              <input
                value={customCompany}
                onChange={(e) => setCustomCompany(e.target.value)}
                placeholder="e.g. Acme Global"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </label>

            {mode === 'cv' ? (
              <label className="block">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  CV Template
                </span>
                <select
                  value={template}
                  onChange={(e) => setTemplate(e.target.value as CvTemplateId)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  {TEMPLATES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Document Type
                  </span>
                  <select
                    value={letterKind}
                    onChange={(e) => setLetterKind(e.target.value as typeof letterKind)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  >
                    <option value="cover_letter">Cover Letter</option>
                    <option value="application_email">Application Email</option>
                    <option value="motivation_letter">Motivation Letter</option>
                    <option value="statement_of_interest">Statement of Interest</option>
                    <option value="why_this_company">Why Do You Want to Work Here?</option>
                    <option value="why_hire_you">Why Should We Hire You?</option>
                    <option value="salary_expectation">Salary Expectation Response</option>
                    <option value="relocation_statement">Relocation &amp; Availability Statement</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Tone</span>
                  <select
                    value={tone}
                    onChange={(e) => setTone(e.target.value as typeof tone)}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  >
                    <option value="modern_tech">Modern &amp; Crisp</option>
                    <option value="executive">Executive</option>
                    <option value="academic">Academic / Research</option>
                    <option value="concise">Concise Screening Answer</option>
                  </select>
                </label>
              </>
            )}

            <label className="block">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Job Description
              </span>
              <textarea
                rows={4}
                value={customDesc}
                onChange={(e) => setCustomDesc(e.target.value)}
                placeholder="Paste job requirements..."
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </label>

            {error && (
              <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={generating}
              onClick={handleGenerate}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-60"
            >
              {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {mode === 'cv' ? 'Generate Tailored CV' : 'Generate Personalized Document'}
            </button>
          </div>

          {/* Version History */}
          <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
              <History className="w-4 h-4 text-blue-600" /> Saved Version History ({historyDocs.length})
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {historyDocs.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setActiveDocTitle(d.title);
                    setEditableMarkdown(d.contentMarkdown);
                    setQualityNotes(d.qualityNotes || '');
                  }}
                  className="w-full py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded px-1"
                >
                  <div className="text-xs font-medium text-slate-900 dark:text-white truncate">
                    v{d.version} · {d.title}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{d.template}</div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Preview & Export */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setEditTab('preview')}
                className={`px-3 py-1 rounded text-xs font-medium ${
                  editTab === 'preview'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                Formatted Preview
              </button>
              <button
                type="button"
                onClick={() => setEditTab('edit')}
                className={`px-3 py-1 rounded text-xs font-medium ${
                  editTab === 'edit'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                Edit Markdown
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!editableMarkdown}
                onClick={() =>
                  exportMarkdownToPdf(
                    activeDocTitle || `${profile.fullName} — ${targetCompany}`,
                    editableMarkdown,
                    `${profile.fullName}-${targetCompany}.pdf`.replace(/\s+/g, '_')
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium disabled:opacity-40"
              >
                <FileDown className="w-3.5 h-3.5" /> Export PDF
              </button>
              <button
                type="button"
                disabled={!editableMarkdown}
                onClick={() =>
                  exportMarkdownToDocx(
                    activeDocTitle || `${profile.fullName} — ${targetCompany}`,
                    editableMarkdown,
                    `${profile.fullName}-${targetCompany}.docx`.replace(/\s+/g, '_')
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium disabled:opacity-40"
              >
                <FileDown className="w-3.5 h-3.5" /> Export DOCX
              </button>
            </div>
          </div>

          {qualityNotes && (
            <div className="mt-3 px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{qualityNotes}</span>
            </div>
          )}

          <div className="mt-4 flex-1 min-h-[460px]">
            {!editableMarkdown ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-sm text-slate-500 py-16">
                Select a target role on the left and click Generate to build your verified, ATS-ready document.
              </div>
            ) : editTab === 'preview' ? (
              <div className="prose prose-sm dark:prose-invert max-w-none p-4 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40">
                <Markdown>{editableMarkdown}</Markdown>
              </div>
            ) : (
              <textarea
                rows={20}
                value={editableMarkdown}
                onChange={(e) => setEditableMarkdown(e.target.value)}
                className="w-full h-full font-mono text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-4"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
