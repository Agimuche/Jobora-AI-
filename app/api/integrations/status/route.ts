import { NextRequest, NextResponse } from 'next/server';
import { verifyBearerAuth } from '@/lib/firebase-admin';
import { getConfiguredAiProviders } from '@/lib/ai-provider';

export async function GET(req: NextRequest) {
  const auth = await verifyBearerAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  return NextResponse.json({
    aiProviders: getConfiguredAiProviders(),
    payments: {
      paystackConfigured: Boolean(process.env.PAYSTACK_SECRET_KEY),
      stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
    },
    emailProviders: {
      gmailSupported: true,
      outlookConfigured: Boolean(process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET),
    },
    jobSources: [
      { name: 'RemoteOK', mode: 'Live Public API', status: 'operational' },
      { name: 'Remotive', mode: 'Live Public API', status: 'operational' },
      { name: 'Arbeitnow', mode: 'Live Public API', status: 'operational' },
      { name: 'Jobicy', mode: 'Live Public API', status: 'operational' },
      { name: 'Greenhouse Boards', mode: 'Official Public ATS API', status: 'operational' },
      { name: 'Lever Postings', mode: 'Official Public ATS API', status: 'operational' },
    ],
  });
}
