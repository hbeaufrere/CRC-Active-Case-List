import { NextRequest, NextResponse } from 'next/server';
import { isSyncRequest } from '@/lib/annual-exams';
import { saveWrmdBirds } from '@/lib/control-board';

// PUT (CRC Control Board only): { readAt: ISO time, birds: [...] } — every wild bird still in care in WRMD, replacing the previous list.
export async function PUT(request: NextRequest) {
  if (!isSyncRequest(request)) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  const body = await request.json().catch(() => null);
  const count = await saveWrmdBirds(body?.birds, body?.readAt);
  if (count === null) return NextResponse.json({ error: 'No birds in the request; the list was left as it was' }, { status: 400 });
  return NextResponse.json({ ok: true, count });
}
