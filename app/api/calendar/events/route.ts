import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyBearerAuth } from '@/lib/firebase-admin';

const CreateEventSchema = z.object({
  summary: z.string().min(1).max(200),
  description: z.string().max(4000).optional().default(''),
  location: z.string().max(500).optional().default(''),
  startIso: z.string().min(10).max(64),
  endIso: z.string().min(10).max(64),
  timeZone: z.string().max(64).optional().default('UTC'),
  reminderMinutes: z.array(z.number().int().min(5).max(10080)).max(5).optional().default([1440, 120, 30]),
  confirmedByUser: z.literal(true),
});

export async function GET(req: NextRequest) {
  const auth = await verifyBearerAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  const workspaceToken = req.headers.get('X-Workspace-Token');
  if (!workspaceToken) {
    return NextResponse.json(
      { error: 'Google Calendar authorization required.' },
      { status: 401 }
    );
  }

  try {
    const nowIso = encodeURIComponent(new Date().toISOString());
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${nowIso}&maxResults=25&singleEvents=true&orderBy=startTime`,
      {
        headers: { Authorization: `Bearer ${workspaceToken}` },
      }
    );

    if (!res.ok) {
      const errBody = await res.text();
      return NextResponse.json(
        { error: `Calendar API error (${res.status}): ${errBody.slice(0, 200)}` },
        { status: res.status === 401 ? 401 : 502 }
      );
    }

    const json = (await res.json()) as { items?: Array<Record<string, unknown>> };
    return NextResponse.json({ events: json.items || [] });
  } catch (err) {
    console.error('Calendar fetch error:', err);
    return NextResponse.json({ error: 'Failed to load calendar events.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await verifyBearerAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  const workspaceToken = req.headers.get('X-Workspace-Token');
  if (!workspaceToken) {
    return NextResponse.json(
      { error: 'Google Calendar authorization required.' },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();
    const parsed = CreateEventSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Explicit user confirmation and valid event fields are required.' },
        { status: 400 }
      );
    }

    const { summary, description, location, startIso, endIso, timeZone, reminderMinutes } =
      parsed.data;

    const eventPayload = {
      summary,
      description,
      location,
      start: { dateTime: new Date(startIso).toISOString(), timeZone },
      end: { dateTime: new Date(endIso).toISOString(), timeZone },
      reminders: {
        useDefault: false,
        overrides: reminderMinutes.map((minutes) => ({
          method: 'popup',
          minutes,
        })),
      },
    };

    const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${workspaceToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(eventPayload),
    });

    if (!res.ok) {
      const errBody = await res.text();
      return NextResponse.json(
        { error: `Calendar creation failed (${res.status}): ${errBody.slice(0, 200)}` },
        { status: res.status === 401 ? 401 : 502 }
      );
    }

    const created = (await res.json()) as { id: string; htmlLink?: string };
    return NextResponse.json({
      created: true,
      eventId: created.id,
      htmlLink: created.htmlLink || '',
    });
  } catch (err) {
    console.error('Calendar create error:', err);
    return NextResponse.json({ error: 'Failed to create Google Calendar event.' }, { status: 500 });
  }
}
