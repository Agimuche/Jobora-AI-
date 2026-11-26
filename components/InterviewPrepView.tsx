'use client';

import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Markdown from 'react-markdown';
import {
  FileDown,
  Loader2,
  Mic,
  MicOff,
  Play,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import { getFirebaseIdToken } from '@/lib/firebase-client';
import { exportMarkdownToPdf } from '@/lib/document-export';
import { saveInterviewRecord, writeAuditLog } from '@/lib/firestore-service';
import type {
  DiscoveredJob,
  InterviewRecord,
  KnowledgeItem,
  UserProfile,
} from '@/lib/types';

interface InterviewPrepViewProps {
  profile: UserProfile;
  knowledge: KnowledgeItem[];
  jobs: DiscoveredJob[];
  interviews: InterviewRecord[];
}

interface MockQuestion {
  question: string;
  focusArea: string;
  whatGoodLooksLike: string;
}

interface MockEvaluation {
  relevanceScore: number;
  technicalAccuracyScore: number;
  clarityScore: number;
  structureScore: number;
  completenessScore: number;
  strengths: string[];
  improvements: string[];
  refinedSampleAnswer: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function InterviewPrepView({
  profile,
  knowledge,
  jobs,
  interviews,
}: InterviewPrepViewProps) {
  const [tab, setTab] = useState<'briefing' | 'mock'>('briefing');
  const [selectedInterviewId, setSelectedInterviewId] = useState(interviews[0]?.id || '');
  const [company, setCompany] = useState(interviews[0]?.company || jobs[0]?.company || '');
  const [jobTitle, setJobTitle] = useState(interviews[0]?.jobTitle || jobs[0]?.title || '');
  const [jobDescription, setJobDescription] = useState(jobs[0]?.description || '');

  const [generatingBriefing, setGeneratingBriefing] = useState(false);
  const [briefingMarkdown, setBriefingMarkdown] = useState(interviews[0]?.prepBriefing || '');

  // Mock Interview state
  const [interviewType, setInterviewType] = useState<'technical' | 'behavioral' | 'hr'>('technical');
  const [mockQuestions, setMockQuestions] = useState<MockQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [candidateAnswer, setCandidateAnswer] = useState('');
  const [evaluation, setEvaluation] = useState<MockEvaluation | null>(null);
  const [loadingMock, setLoadingMock] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [timerActive, setTimerActive] = useState(false);

  // Browser SpeechRecognition voice dictation
  const [isListening, setIsListening] = useState(false);
  const voiceSupported = useSyncExternalStore(
    () => () => {},
    () => {
      const win = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstance;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
      };
      return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
    },
    () => false
  );
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore cleanup error
      }
    };
  }, []);

  useEffect(() => {
    if (!timerActive) return;
    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerActive]);

  const knowledgeSummary = knowledge
    .slice(0, 20)
    .map((k) => `${k.itemType}: ${k.title}${k.organization ? ` at ${k.organization}` : ''}${k.description ? ` — ${k.description}` : ''}`)
    .join('\n');

  const handleSelectInterview = (id: string) => {
    setSelectedInterviewId(id);
    const iv = interviews.find((item) => item.id === id);
    if (iv) {
      setCompany(iv.company);
      setJobTitle(iv.jobTitle);
      if (iv.prepBriefing) setBriefingMarkdown(iv.prepBriefing);
      const matchingJob = jobs.find(
        (j) =>
          j.company.toLowerCase() === iv.company.toLowerCase() &&
          j.title.toLowerCase().includes(iv.jobTitle.toLowerCase())
      );
      if (matchingJob?.description) setJobDescription(matchingJob.description);
    }
  };

  const handleGenerateBriefing = async () => {
    if (!company.trim() || !jobTitle.trim()) {
      setError('Enter both Company and Role Title to generate a tailored briefing.');
      return;
    }
    setError(null);
    setGeneratingBriefing(true);
    try {
      const idToken = await getFirebaseIdToken();
      if (!idToken) throw new Error('Authentication expired.');

      const res = await fetch('/api/interview/prep', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mode: 'briefing',
          company,
          jobTitle,
          jobDescription,
          knowledgeSummary,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate briefing.');

      setBriefingMarkdown(data.briefing || '');
      if (selectedInterviewId) {
        const iv = interviews.find((item) => item.id === selectedInterviewId);
        if (iv) {
          await saveInterviewRecord(profile.uid, {
            ...iv,
            prepBriefing: data.briefing || '',
          });
        }
      }
      await writeAuditLog(
        profile.uid,
        'interview_briefing_generated',
        profile.email,
        `Generated interview prep briefing for ${jobTitle} at ${company}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Briefing generation failed.');
    } finally {
      setGeneratingBriefing(false);
    }
  };

  const handleStartMockSession = async () => {
    if (!company.trim() || !jobTitle.trim()) {
      setError('Specify Company and Role Title before starting a mock session.');
      return;
    }
    setError(null);
    setLoadingMock(true);
    setEvaluation(null);
    setCandidateAnswer('');
    try {
      const idToken = await getFirebaseIdToken();
      if (!idToken) throw new Error('Authentication expired.');

      const res = await fetch('/api/interview/prep', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mode: 'mock_questions',
          company,
          jobTitle,
          jobDescription,
          interviewType,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to prepare mock questions.');

      setMockQuestions(data.questions || []);
      setCurrentIdx(0);
      setElapsedSeconds(0);
      setTimerActive(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mock session failed.');
    } finally {
      setLoadingMock(false);
    }
  };

  const handleEvaluateAnswer = async () => {
    const activeQ = mockQuestions[currentIdx];
    if (!activeQ || !candidateAnswer.trim()) return;
    setError(null);
    setEvaluating(true);
    setTimerActive(false);
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
    }
    try {
      const idToken = await getFirebaseIdToken();
      if (!idToken) throw new Error('Authentication expired.');

      const res = await fetch('/api/interview/prep', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mode: 'mock_evaluate',
          company,
          jobTitle,
          knowledgeSummary,
          question: activeQ.question,
          candidateAnswer,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Evaluation failed.');

      const evalData = data.evaluation as MockEvaluation;
      setEvaluation(evalData);

      if (selectedInterviewId) {
        const iv = interviews.find((item) => item.id === selectedInterviewId);
        if (iv) {
          await saveInterviewRecord(profile.uid, {
            ...iv,
            mockFeedbackSummary: `Q: ${activeQ.question}\nScores — Relevance: ${evalData.relevanceScore}%, Tech: ${evalData.technicalAccuracyScore}%, Clarity: ${evalData.clarityScore}%, Structure: ${evalData.structureScore}%, Completeness: ${evalData.completenessScore}%`,
          });
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evaluation failed.');
    } finally {
      setEvaluating(false);
    }
  };

  const toggleVoiceInput = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) return;

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = false;
    rec.lang = 'en-US';
    rec.onresult = (event) => {
      let chunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          chunk += event.results[i][0].transcript + ' ';
        }
      }
      if (chunk) {
        setCandidateAnswer((prev) => `${prev}${prev ? ' ' : ''}${chunk.trim()}`);
      }
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    recognitionRef.current = rec;
    rec.start();
    setIsListening(true);
  };

  const activeQuestion = mockQuestions[currentIdx];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Interview Preparation &amp; Mock Coach
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Generate role briefings grounded in your verified profile and practice timed mock responses with structured rubric feedback.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setTab('briefing')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium ${
              tab === 'briefing'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Role Briefing
          </button>
          <button
            type="button"
            onClick={() => setTab('mock')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium ${
              tab === 'mock'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Interactive Mock Interview
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Target Context Bar */}
      <div className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Select Tracked Interview
            </span>
            <select
              value={selectedInterviewId}
              onChange={(e) => handleSelectInterview(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="">Manual Role Entry</option>
              {interviews.map((iv) => (
                <option key={iv.id} value={iv.id}>
                  {iv.company} — {iv.jobTitle}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Company</span>
            <input
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="Employer name"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
          </label>
          <label className="block md:col-span-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Role Title</span>
            <input
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="Target role title"
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
            />
          </label>
        </div>
        <label className="block">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Job Description / Interview Context
          </span>
          <textarea
            rows={2}
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            placeholder="Paste job description or interview notes for tighter question & STAR alignment..."
            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          />
        </label>
      </div>

      {tab === 'briefing' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Tailored Role &amp; STAR Briefing
            </h2>
            <div className="flex items-center gap-2">
              {briefingMarkdown && (
                <button
                  type="button"
                  onClick={() =>
                    exportMarkdownToPdf(
                      `Interview Briefing — ${jobTitle} (${company})`,
                      briefingMarkdown,
                      `${company}-${jobTitle}-briefing.pdf`.toLowerCase().replace(/[^a-z0-9.-]/g, '-')
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <FileDown className="w-3.5 h-3.5" /> Export PDF
                </button>
              )}
              <button
                type="button"
                onClick={handleGenerateBriefing}
                disabled={generatingBriefing}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-60"
              >
                {generatingBriefing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                Generate Interview Briefing
              </button>
            </div>
          </div>

          {briefingMarkdown ? (
            <div className="prose prose-sm dark:prose-invert max-w-none pt-2 border-t border-slate-100 dark:border-slate-800">
              <Markdown>{briefingMarkdown}</Markdown>
            </div>
          ) : (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Select an upcoming interview or enter role details above, then click &ldquo;Generate Interview Briefing&rdquo;.
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <select
                  value={interviewType}
                  onChange={(e) => setInterviewType(e.target.value as typeof interviewType)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                >
                  <option value="technical">Technical Screen</option>
                  <option value="behavioral">Behavioral (STAR)</option>
                  <option value="hr">HR &amp; Culture</option>
                </select>
                <button
                  type="button"
                  onClick={handleStartMockSession}
                  disabled={loadingMock}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-60"
                >
                  {loadingMock ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                  {mockQuestions.length > 0 ? 'Restart 5-Question Session' : 'Start Mock Session'}
                </button>
              </div>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                Timer: {Math.floor(elapsedSeconds / 60)}:{String(elapsedSeconds % 60).padStart(2, '0')}
              </span>
            </div>

            {activeQuestion ? (
              <div className="space-y-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-mono tabular-nums">
                    Question {currentIdx + 1} / {mockQuestions.length}
                  </span>
                  <span>Focus: {activeQuestion.focusArea}</span>
                </div>
                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-medium text-slate-900 dark:text-white">
                  {activeQuestion.question}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      Your Response (Text or Voice Dictation)
                    </span>
                    {voiceSupported && (
                      <button
                        type="button"
                        onClick={toggleVoiceInput}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium ${
                          isListening
                            ? 'bg-red-600 text-white'
                            : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                        {isListening ? 'Stop Microphone' : 'Dictate Answer'}
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={6}
                    value={candidateAnswer}
                    onChange={(e) => setCandidateAnswer(e.target.value)}
                    placeholder="Type or dictate your structured answer (Situation, Task, Action, Result)..."
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={currentIdx === 0}
                      onClick={() => {
                        setCurrentIdx((i) => Math.max(0, i - 1));
                        setEvaluation(null);
                        setCandidateAnswer('');
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={currentIdx >= mockQuestions.length - 1}
                      onClick={() => {
                        setCurrentIdx((i) => Math.min(mockQuestions.length - 1, i + 1));
                        setEvaluation(null);
                        setCandidateAnswer('');
                        setElapsedSeconds(0);
                        setTimerActive(true);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs disabled:opacity-40"
                    >
                      Next Question
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={evaluating || !candidateAnswer.trim()}
                    onClick={handleEvaluateAnswer}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50"
                  >
                    {evaluating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    Evaluate Response
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-12 text-center text-sm text-slate-500">
                Click &ldquo;Start Mock Session&rdquo; to practice 5 tailored questions with content, clarity, technical accuracy, and STAR structure scoring.
              </div>
            )}
          </div>

          {/* Rubric Evaluation Panel */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Response Content Evaluation
            </h2>
            {evaluation ? (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 block">Relevance</span>
                    <strong className="text-sm text-slate-900 dark:text-white">{evaluation.relevanceScore}%</strong>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 block">Accuracy</span>
                    <strong className="text-sm text-slate-900 dark:text-white">{evaluation.technicalAccuracyScore}%</strong>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 block">Clarity</span>
                    <strong className="text-sm text-slate-900 dark:text-white">{evaluation.clarityScore}%</strong>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500 block">STAR Structure</span>
                    <strong className="text-sm text-slate-900 dark:text-white">{evaluation.structureScore}%</strong>
                  </div>
                </div>

                <div>
                  <h3 className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1">Strengths</h3>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                    {evaluation.strengths.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h3 className="font-semibold text-amber-700 dark:text-amber-400 mb-1">Improvements</h3>
                  <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                    {evaluation.improvements.map((imp, i) => (
                      <li key={i}>{imp}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-white mb-1">Refined Answer Example</h3>
                  <p className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 leading-relaxed">
                    {evaluation.refinedSampleAnswer}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 leading-relaxed">
                Submit an answer to receive objective rubric feedback on relevance, technical accuracy, clarity, STAR structure, and completeness. Evaluations assess response quality only and never claim to predict hiring outcomes.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
