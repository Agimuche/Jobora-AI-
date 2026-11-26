import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyBearerAuth } from '@/lib/firebase-admin';

const SendEmailSchema = z.object({
  to: z.string().email().max(320),
  subject: z.string().min(1).max(300),
  body: z.string().min(1).max(5000),
  threadId: z.string().max(180).optional(),
  confirmedByUser: z.literal(true),
});

export async function POST(req: NextRequest) {
  const auth = await verifyBearerAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  const workspaceToken = req.headers.get('X-Workspace-Token');
  if (!workspaceToken) {
    return NextResponse.json(
      { error: 'Gmail authorization required before sending.' },
      { status: 401 }
    );
  }

  try {
    const json = await req.json();
    const parsed = SendEmailSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Explicit user confirmation and valid email fields are required.' },
        { status: 400 }
      );
    }

    const { to, subject, body, threadId } = parsed.data;
    const cleanSubject = subject.replace(/[\r\n]/g, ' ');
    const cleanTo = to.replace(/[\r\n]/g, '');

    const rawMime = [
      `To: ${cleanTo}`,
      `Subject: ${cleanSubject}`,
      'Content-Type: text/plain; charset="UTF-8"',
      '',
      body,
    ].join('\r\n');

    const encoded = Buffer.from(rawMime)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    const payload: Record<string, string> = { raw: encoded };
    if (threadId) payload.threadId = threadId;

    const sendRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${workspaceToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!sendRes.ok) {
      const errText = await sendRes.text();
      return NextResponse.json(
        { error: `Gmail send failed (${sendRes.status}): ${errText.slice(0, 200)}` },
        { status: sendRes.status === 401 ? 401 : 502 }
      );
    }

    const sentData = (await sendRes.json()) as { id: string; threadId?: string };
    return NextResponse.json({
      sent: true,
      messageId: sentData.id,
      threadId: sentData.threadId || threadId || '',
    });
  } catch (err) {
    console.error('Gmail send error:', err);
    return NextResponse.json({ error: 'Failed to send email via Gmail.' }, { status: 500 });
  }
}
