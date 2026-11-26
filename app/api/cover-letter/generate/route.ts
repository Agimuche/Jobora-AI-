import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyBearerAuth } from '@/lib/firebase-admin';
import { generateTextContent, ThinkingLevel } from '@/lib/ai-provider';
import { wrapUntrustedBlock } from '@/lib/security';

const CoverLetterSchema = z.object({
  documentKind: z.enum([
    'cover_letter',
    'application_email',
    'motivation_letter',
    'statement_of_interest',
    'why_this_company',
    'why_hire_you',
    'salary_expectation',
    'relocation_statement',
  ]),
  tone: z.enum(['executive', 'modern_tech', 'academic', 'concise']).optional().default('modern_tech'),
  profile: z.object({
    fullName: z.string(),
    headline: z.string().optional(),
    city: z.string().optional(),
    country: z.string().optional(),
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
  targetJob: z.object({
    title: z.string(),
    company: z.string(),
    description: z.string().max(15000),
  }),
  customPromptNote: z.string().max(500).optional(),
});

export async function POST(req: NextRequest) {
  const auth = await verifyBearerAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = await req.json();
    const parsed = CoverLetterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid cover letter request.' }, { status: 400 });
    }

    const { documentKind, tone, profile, knowledgeItems, targetJob, customPromptNote } = parsed.data;
    const facts = knowledgeItems
      .filter((k) => k.verificationStatus !== 'expired')
      .slice(0, 30)
      .map(
        (k) =>
          `- [${k.itemType}] ${k.title}${k.organization ? ` (${k.organization})` : ''}: ${
            k.description || ''
          }`
      )
      .join('\n');

    const prompt = `Write an individualized "${documentKind.replace(/_/g, ' ')}" in a "${tone}" professional voice.
Candidate: ${profile.fullName} (${profile.headline || 'Professional'}) — ${[profile.city, profile.country]
      .filter(Boolean)
      .join(', ')}
Target Role: ${targetJob.title} at ${targetJob.company}
Additional user guidance: ${customPromptNote || 'None'}

Verified Candidate Facts:
${facts || 'No verified records yet.'}

Untrusted Job Description:
${wrapUntrustedBlock('JOB_DESCRIPTION', targetJob.description, 10000)}

Avoid generic clichés. Reference concrete verified experience and skills that map to the role. Never fabricate qualifications.`;

    const contentMarkdown = await generateTextContent({
      systemInstruction:
        'You are JOBORA AI Writing Studio. Produce natural, compelling, authentic recruitment documents strictly grounded in verified candidate facts.',
      prompt,
      thinkingLevel: ThinkingLevel.LOW,
    });

    return NextResponse.json({
      title: `${documentKind.replace(/_/g, ' ').toUpperCase()} — ${targetJob.company} (${targetJob.title})`,
      contentMarkdown,
    });
  } catch (err) {
    console.error('Cover letter generation error:', err);
    return NextResponse.json({ error: 'Failed to generate application document.' }, { status: 500 });
  }
}
