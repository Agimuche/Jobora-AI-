import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyBearerAuth } from '@/lib/firebase-admin';
import { generateStructuredJson, ThinkingLevel, Type } from '@/lib/ai-provider';

const GapSchema = z.object({
  verifiedSkills: z.array(z.string().max(100)).max(80),
  targetJobTitles: z.array(z.string().max(120)).max(20),
  missingSkillsObserved: z.array(z.string().max(100)).max(60),
});

const gapResponseSchema = {
  type: Type.OBJECT,
  properties: {
    topMissingSkills: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          skill: { type: Type.STRING },
          priority: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
          reason: { type: Type.STRING },
        },
        required: ['skill', 'priority', 'reason'],
      },
    },
    recommendedCertifications: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          provider: { type: Type.STRING },
          relevance: { type: Type.STRING },
        },
        required: ['name', 'provider', 'relevance'],
      },
    },
    portfolioProjectIdeas: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          outcome: { type: Type.STRING },
          skillsCovered: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['title', 'outcome', 'skillsCovered'],
      },
    },
  },
  required: ['topMissingSkills', 'recommendedCertifications', 'portfolioProjectIdeas'],
};

export async function POST(req: NextRequest) {
  const auth = await verifyBearerAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = await req.json();
    const parsed = GapSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid career intelligence payload.' }, { status: 400 });
    }

    const { verifiedSkills, targetJobTitles, missingSkillsObserved } = parsed.data;

    const analysis = await generateStructuredJson({
      systemInstruction:
        'You are JOBORA AI Career Development Advisor. Analyze real gaps between verified skills and target roles. Recommend practical certifications, courses, and portfolio projects without inventing credentials.',
      contents: `Target Roles: ${targetJobTitles.join(', ') || 'General Software & Tech'}
Candidate Verified Skills: ${verifiedSkills.join(', ') || 'None specified yet'}
Missing Skills Observed Across Discovered Vacancies: ${missingSkillsObserved.join(', ') || 'None recorded yet'}`,
      responseSchema: gapResponseSchema,
      thinkingLevel: ThinkingLevel.LOW,
    });

    return NextResponse.json(analysis);
  } catch (err) {
    console.error('Career gaps error:', err);
    return NextResponse.json({ error: 'Failed to analyze career skill gaps.' }, { status: 500 });
  }
}
