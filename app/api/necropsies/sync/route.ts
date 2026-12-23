import { NextRequest, NextResponse } from 'next/server';
import { isSyncRequest } from '@/lib/annual-exams';
import { saveNecropsies } from '@/lib/control-board';

// PUT (CRC Control Board only): { records: [...] } — the whole necropsy list, replacing the one shown here.
export async function PUT(request: NextRequest) {
  if (!isSyncRequest(request)) return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  const body = await request.json().catch(() => null);
  const count = await saveNecropsies(body?.records);
  if (count === null) return NextResponse.json({ error: 'No necropsies in the request; the list was left as it was' }, { status: 400 });
  return NextResponse.json({ ok: true, count });
}
