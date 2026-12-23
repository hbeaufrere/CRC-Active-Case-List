import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { cases, caseHistory } from '@/db/schema';
import { getSession } from '@/lib/auth';
import { ensureCaseNumberOptional } from '@/lib/case-schema';
import { getWrmdBirds, newBirds } from '@/lib/control-board';
import { wrmdUrl } from '@/lib/wrmd';

async function current() {
  const [snapshot, known] = await Promise.all([
    getWrmdBirds(),
    db.select({ caseNumber: cases.caseNumber, wrmdCaseNumber: cases.wrmdCaseNumber, species: cases.species, commonName: cases.commonName,
      status: cases.status, category: cases.category }).from(cases),
  ]);
  return { updatedAt: snapshot?.asOf ?? null, birds: snapshot ? newBirds(snapshot.items, known) : [] };
}

// GET: the WRMD birds in care that are not on the case list yet.
export async function GET() {
  if (!(await getSession())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    return NextResponse.json(await current());
  } catch (error) {
    console.error('WRMD list error:', error);
    return NextResponse.json({ error: 'The WRMD birds could not be loaded' }, { status: 500 });
  }
}

// POST { caseNos: ["26-188", …] }: adds those birds to the rehabilitation list.
export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await request.json().catch(() => null);
  const wanted = new Set(Array.isArray(body?.caseNos) ? body.caseNos.map(String) : []);
  if (!wanted.size) return NextResponse.json({ error: 'Choose at least one bird' }, { status: 400 });
  try {
    // checked again here: someone else may have added the bird since the window was opened
    const birds = (await current()).birds.filter(b => wanted.has(b.caseNo));
    if (birds.some(b => !b.vmacsNo)) await ensureCaseNumberOptional();
    for (const b of birds) {
      await db.transaction(async tx => {
        const [added] = await tx.insert(cases).values({
          caseNumber: b.vmacsNo || null, wrmdCaseNumber: b.caseNo, category: 'rehab', species: b.species,
          activeProblems: b.diagnosis || b.reason, currentTreatments: '', plan: '', location: b.location || null,
          intakeDate: b.admitted || null, intakeReason: b.reason || null, externalLink: b.url || wrmdUrl(b.caseNo),
          createdBy: session.initials, updatedBy: session.initials,
        }).returning({ id: cases.id });
        await tx.insert(caseHistory).values({ caseId: added.id, fieldChanged: 'case_created',
          newValue: `WRMD ${b.caseNo}, imported from WRMD`, changedBy: session.initials });
      });
    }
    return NextResponse.json({ ok: true, added: birds.length });
  } catch (error) {
    console.error('WRMD import error:', error);
    return NextResponse.json({ error: 'The import stopped before the end. Open the window again to see which birds are left.' }, { status: 500 });
  }
}
