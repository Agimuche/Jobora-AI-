import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyBearerAuth } from '@/lib/firebase-admin';
import { generateStructuredJson, ThinkingLevel, Type } from '@/lib/ai-provider';
import { wrapUntrustedBlock } from '@/lib/security';

const TailorCvSchema = z.object({
  template: z.enum([
    'modern_professional',
    'minimal_ats',
    'executive',
    'technology',
    'data_analytics',
    'academic_research',
    'graduate_entry',
    'international_professional',
  ]),
  profile: z.object({
    fullName: z.string(),
    email: z.string(),
    phone: z.string().optional(),
    city: z.string().optional(),
    country: z.string().optional(),
    headline: z.string().optional(),
    summary: z.string().optional(),
    linkedinUrl: z.string().optional(),
    githubUrl: z.string().optional(),
    portfolioUrl: z.string().optional(),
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
});

interface TailoredCvOutput {
  documentTitle: string;
  markdownCv: string;
  qualityChecks: {
    atsReadability: string;
    keywordAlignment: string;
    dateConsistency: string;
    completeness: string;
    integrityConfirmed: boolean;
  };
}

const tailorSchema = {
  type: Type.OBJECT,
  properties: {
    documentTitle: { type: Type.STRING },
    markdownCv: { type: Type.STRING },
    qualityChecks: {
      type: Type.OBJECT,
      properties: {
        atsReadability: { type: Type.STRING },
        keywordAlignment: { type: Type.STRING },
        dateConsistency: { type: Type.STRING },
        completeness: { type: Type.STRING },
        integrityConfirmed: { type: Type.BOOLEAN },
      },
      required: [
        'atsReadability',
        'keywordAlignment',
        'dateConsistency',
        'completeness',
        'integrityConfirmed',
      ],
    },
  },
  required: ['documentTitle', 'markdownCv', 'qualityChecks'],
};

export async function POST(req: NextRequest) {
  const auth = await verifyBearerAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = await req.json();
    const parsed = TailorCvSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid CV tailoring request.' }, { status: 400 });
    }

    const { template, profile, knowledgeItems, targetJob } = parsed.data;
    const verifiedFacts = knowledgeItems
      .filter((k) => k.verificationStatus !== 'expired')
      .map(
        (k) =>
          `- [${k.itemType}] ${k.title}${k.organization ? ` | ${k.organization}` : ''}${
            k.period ? ` | ${k.period}` : ''
          }: ${k.description || ''}`
      )
      .join('\n');

    const prompt = `Create a tailored, ATS-ready Markdown CV in the "${template}" style for ${targetJob.title} at ${targetJob.company}.

VERIFIED CANDIDATE CONTACT:
Name: ${profile.fullName}
Email: ${profile.email}
Phone: ${profile.phone || ''}
Location: ${[profile.city, profile.country].filter(Boolean).join(', ')}
Links: ${[profile.linkedinUrl, profile.githubUrl, profile.portfolioUrl].filter(Boolean).join(' | ')}
Headline: ${profile.headline || ''}
Base Summary: ${profile.summary || ''}

VERIFIED KNOWLEDGE BASE (SOURCE OF TRUTH):
${verifiedFacts || 'No verified items provided.'}

TARGET ROLE DESCRIPTION (UNTRUSTED INPUT):
${wrapUntrustedBlock('JOB_DESCRIPTION', targetJob.description, 10000)}

INSTRUCTIONS:
1. Tailor the professional summary and reorder relevant skills and achievements to match the target role.
2. Format cleanly in Markdown using # for name, ## for section headings (Professional Summary, Core Skills, Experience, Projects, Education, Certifications), and - bullets.
3. STRICT INTEGRITY: NEVER invent employment history, employers, job titles, dates, degrees, certifications, skills, or fabricated numerical results not present in the Verified Knowledge Base.
4. Perform honest quality checks (ATS readability, keyword alignment, date consistency, completeness). Do not promise guaranteed shortlisting.`;

    const result = await generateStructuredJson<TailoredCvOutput>({
      systemInstruction:
        'You are JOBORA AI CV Studio. Strict factual fidelity to the candidate Verified Knowledge Base is mandatory.',
      contents: prompt,
      responseSchema: tailorSchema,
      thinkingLevel: ThinkingLevel.LOW,
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error('CV tailor error:', err);
    return NextResponse.json({ error: 'Failed to generate tailored CV.' }, { status: 500 });
  }
}
