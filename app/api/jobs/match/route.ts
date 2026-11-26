import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyBearerAuth } from '@/lib/firebase-admin';
import { generateStructuredJson, ThinkingLevel, Type } from '@/lib/ai-provider';
import { categorizeMatchScore, computeWeightedScore } from '@/lib/matching-engine';
import { wrapUntrustedBlock } from '@/lib/security';
import { DEFAULT_MATCH_WEIGHTS } from '@/lib/types';

const MatchRequestSchema = z.object({
  job: z.object({
    id: z.string(),
    title: z.string().max(220),
    company: z.string().max(180),
    location: z.string().max(160).optional().default(''),
    description: z.string().max(15000),
    sponsorshipStatus: z.string().optional().default('not_specified'),
  }),
  knowledgeItems: z.array(
    z.object({
      itemType: z.string(),
      title: z.string(),
      organization: z.string().optional(),
      period: z.string().optional(),
      description: z.string().optional(),
      verificationStatus: z.string(),
    })
  ),
  preferences: z
    .object({
      desiredTitles: z.array(z.string()).optional(),
      preferredCountries: z.array(z.string()).optional(),
      visaSponsorshipPreference: z.string().optional(),
    })
    .optional(),
  weights: z
    .object({
      skills: z.number().min(0).max(100),
      experience: z.number().min(0).max(100),
      education: z.number().min(0).max(100),
      responsibilities: z.number().min(0).max(100),
      preferences: z.number().min(0).max(100),
      other: z.number().min(0).max(100),
    })
    .optional(),
});

interface AiMatchOutput {
  subscores: {
    skills: number;
    experience: number;
    education: number;
    responsibilities: number;
    preferences: number;
    other: number;
  };
  matchingSkills: string[];
  missingSkills: string[];
  explanation: string;
}

const matchSchema = {
  type: Type.OBJECT,
  properties: {
    subscores: {
      type: Type.OBJECT,
      properties: {
        skills: { type: Type.INTEGER },
        experience: { type: Type.INTEGER },
        education: { type: Type.INTEGER },
        responsibilities: { type: Type.INTEGER },
        preferences: { type: Type.INTEGER },
        other: { type: Type.INTEGER },
      },
      required: ['skills', 'experience', 'education', 'responsibilities', 'preferences', 'other'],
    },
    matchingSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
    missingSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
    explanation: { type: Type.STRING },
  },
  required: ['subscores', 'matchingSkills', 'missingSkills', 'explanation'],
};

export async function POST(req: NextRequest) {
  const auth = await verifyBearerAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = await req.json();
    const parsed = MatchRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid match request payload.' }, { status: 400 });
    }

    const { job, knowledgeItems, preferences, weights } = parsed.data;
    const activeWeights = weights ?? DEFAULT_MATCH_WEIGHTS;

    const verifiedFacts = knowledgeItems
      .filter((k) => k.verificationStatus !== 'expired')
      .map(
        (k) =>
          `[${k.itemType.toUpperCase()} | ${k.verificationStatus}] ${k.title}${
            k.organization ? ` @ ${k.organization}` : ''
          }${k.period ? ` (${k.period})` : ''}: ${k.description || ''}`
      )
      .join('\n');

    const prompt = `Evaluate candidate compatibility for this role.
Candidate Verified Knowledge Profile:
${verifiedFacts || 'No verified records yet.'}

Candidate Preferences:
${JSON.stringify(preferences || {})}

Job Title: ${job.title}
Company: ${job.company}
Location: ${job.location}
Sponsorship Status: ${job.sponsorshipStatus}
Untrusted Job Description:
${wrapUntrustedBlock('JOB_DESCRIPTION', job.description, 10000)}

Score each dimension from 0 to 100 based ONLY on actual evidence. Do NOT automatically reject an incomplete job description; note missing details clearly.`;

    const aiRes = await generateStructuredJson<AiMatchOutput>({
      systemInstruction:
        'You are JOBORA AI Eligibility Analyst. Never invent candidate qualifications. Never guarantee recruitment outcomes. Explain matching qualifications, missing skills, and work-authorization compatibility transparently.',
      contents: prompt,
      responseSchema: matchSchema,
      thinkingLevel: ThinkingLevel.LOW,
    });

    const matchScore = computeWeightedScore(aiRes.subscores, activeWeights);
    const matchCategory = categorizeMatchScore(matchScore);

    return NextResponse.json({
      jobId: job.id,
      matchScore,
      matchCategory,
      subscores: aiRes.subscores,
      matchingSkills: (aiRes.matchingSkills || []).slice(0, 20),
      missingSkills: (aiRes.missingSkills || []).slice(0, 20),
      matchExplanation: aiRes.explanation,
    });
  } catch (err) {
    console.error('Job match error:', err);
    return NextResponse.json({ error: 'Failed to evaluate job compatibility.' }, { status: 500 });
  }
}
