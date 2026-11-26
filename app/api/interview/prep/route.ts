import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyBearerAuth } from '@/lib/firebase-admin';
import { generateStructuredJson, generateTextContent, ThinkingLevel, Type } from '@/lib/ai-provider';
import { wrapUntrustedBlock } from '@/lib/security';

const PrepSchema = z.object({
  mode: z.enum(['briefing', 'mock_questions', 'mock_evaluate']),
  company: z.string().max(180),
  jobTitle: z.string().max(220),
  jobDescription: z.string().max(15000).optional().default(''),
  knowledgeSummary: z.string().max(8000).optional().default(''),
  interviewType: z.enum(['technical', 'behavioral', 'hr']).optional().default('technical'),
  question: z.string().max(1000).optional(),
  candidateAnswer: z.string().max(5000).optional(),
});

const mockQuestionsSchema = {
  type: Type.OBJECT,
  properties: {
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          question: { type: Type.STRING },
          focusArea: { type: Type.STRING },
          whatGoodLooksLike: { type: Type.STRING },
        },
        required: ['question', 'focusArea', 'whatGoodLooksLike'],
      },
    },
  },
  required: ['questions'],
};

const mockEvalSchema = {
  type: Type.OBJECT,
  properties: {
    relevanceScore: { type: Type.INTEGER },
    technicalAccuracyScore: { type: Type.INTEGER },
    clarityScore: { type: Type.INTEGER },
    structureScore: { type: Type.INTEGER },
    completenessScore: { type: Type.INTEGER },
    strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
    improvements: { type: Type.ARRAY, items: { type: Type.STRING } },
    refinedSampleAnswer: { type: Type.STRING },
  },
  required: [
    'relevanceScore',
    'technicalAccuracyScore',
    'clarityScore',
    'structureScore',
    'completenessScore',
    'strengths',
    'improvements',
    'refinedSampleAnswer',
  ],
};

export async function POST(req: NextRequest) {
  const auth = await verifyBearerAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = await req.json();
    const parsed = PrepSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid interview preparation request.' }, { status: 400 });
    }

    const { mode, company, jobTitle, jobDescription, knowledgeSummary, interviewType, question, candidateAnswer } =
      parsed.data;

    if (mode === 'briefing') {
      const briefing = await generateTextContent({
        systemInstruction:
          'You are JOBORA AI Interview Coach. Generate structured, actionable, honest interview preparation grounded ONLY in the candidate real profile and the role description. Never fabricate candidate achievements.',
        prompt: `Create a comprehensive Markdown Interview Preparation Briefing for:
Company: ${company}
Role: ${jobTitle}

Candidate Verified Background:
${knowledgeSummary || 'General technical & professional profile'}

Job Description:
${wrapUntrustedBlock('JOB_DESCRIPTION', jobDescription || `${jobTitle} at ${company}`, 10000)}

Include sections:
## 1. Role & Competency Analysis
## 2. Organization & Context Questions to Research
## 3. Likely Technical & Role-Specific Questions
## 4. Behavioral Questions & STAR Outlines (from Candidate Background)
## 5. Knowledge Gaps to Review Beforehand
## 6. Salary Discussion & Smart Questions to Ask the Interviewer
## 7. Follow-up Thank-You Note Template`,
        thinkingLevel: ThinkingLevel.LOW,
      });

      return NextResponse.json({ briefing });
    }

    if (mode === 'mock_questions') {
      const res = await generateStructuredJson<{
        questions: Array<{ question: string; focusArea: string; whatGoodLooksLike: string }>;
      }>({
        systemInstruction:
          'You are JOBORA AI Mock Interviewer. Generate 5 realistic, focused interview questions.',
        contents: `Generate 5 ${interviewType} interview questions for ${jobTitle} at ${company}.\nContext:\n${wrapUntrustedBlock(
          'JOB_DESCRIPTION',
          jobDescription || jobTitle,
          6000
        )}`,
        responseSchema: mockQuestionsSchema,
        thinkingLevel: ThinkingLevel.LOW,
      });
      return NextResponse.json(res);
    }

    if (!question || !candidateAnswer) {
      return NextResponse.json({ error: 'Question and candidateAnswer are required.' }, { status: 400 });
    }

    const evaluation = await generateStructuredJson({
      systemInstruction:
        'You are JOBORA AI Mock Interview Evaluator. Evaluate ONLY response content, clarity, structure (e.g. STAR), technical accuracy, and completeness. Never claim to measure psychological traits or guarantee interview outcomes.',
      contents: `Role: ${jobTitle} at ${company}
Question: ${question}
Candidate Response: ${wrapUntrustedBlock('CANDIDATE_ANSWER', candidateAnswer, 4500)}
Candidate Verified Background: ${knowledgeSummary || 'Not specified'}`,
      responseSchema: mockEvalSchema,
      thinkingLevel: ThinkingLevel.LOW,
    });

    return NextResponse.json({ evaluation });
  } catch (err) {
    console.error('Interview prep error:', err);
    return NextResponse.json({ error: 'Interview preparation request failed.' }, { status: 500 });
  }
}
