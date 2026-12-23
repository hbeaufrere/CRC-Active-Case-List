import { db } from '@/db';
import { necropsies } from '@/db/schema';
import { desc, sql } from 'drizzle-orm';
import { digits, wrmdKey } from './wrmd';

// Two lists are sent here by the CRC Control Board (Dr. Beaufrère's own app) with the same token as the annual exams:
//   * the necropsies, shown as they are there (nobody edits them here);
//   * the birds still in care in WRMD, which the Control Board reads by itself, for "Import new birds from WRMD".
// Each push is the whole list and replaces the previous one, kept as one row of app_settings, so a push that fails half
// way can never leave a mixture of old and new.

export type MirrorNecropsy = {
  pathNo: string; vmacsNo: string; wrmdNo: string; species: string; name: string; dateDied: string; outcome: string;
  reportStatus: '' | 'preliminary' | 'final' | 'addendum'; pendingTests: string; diagnoses: string; secondaryDx: string;
  addendumDx: string; summary: string; pathologist: string; dateReported: string; vmacsUrl: string; wrmdUnconfirmed: boolean;
};

export type WrmdBird = {
  caseNo: string; species: string; admitted: string; location: string; reason: string; diagnosis: string; vmacsNo: string; url: string;
};

type Snapshot<T> = { asOf: string; items: T[] };

const NECROPSY_KEY = 'control_board_necropsies';
const WRMD_KEY = 'control_board_wrmd_birds';

let ready = false;
async function ensureSettings() {
  if (ready) return;
  await db.run(sql`CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT)`);
  ready = true;
}

async function readSnapshot<T>(key: string): Promise<Snapshot<T> | null> {
  await ensureSettings();
  const r = await db.run(sql`SELECT value FROM app_settings WHERE key = ${key}`);
  const value = r.rows[0]?.value;
  return value ? (JSON.parse(String(value)) as Snapshot<T>) : null;
}

async function writeSnapshot<T>(key: string, items: T[], asOf = new Date()) {
  await ensureSettings();
  const value = JSON.stringify({ asOf: asOf.toISOString(), items } satisfies Snapshot<T>);
  await db.run(sql`INSERT INTO app_settings (key, value) VALUES (${key}, ${value}) ON CONFLICT(key) DO UPDATE SET value = excluded.value`);
}

export const getWrmdBirds = () => readSnapshot<WrmdBird>(WRMD_KEY);

// ── Reading what is pushed ──────────────────────────────────────────────────────────────────────

const text = (v: unknown, max = 200) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '');
const day = (v: unknown) => (/^\d{4}-\d{2}-\d{2}/.test(text(v)) ? text(v).slice(0, 10) : '');
/** Only https links are kept: these end up as links people click. */
const link = (v: unknown) => (/^https:\/\//i.test(text(v, 500)) ? text(v, 500) : '');

/** Stores the necropsy list. Returns how many were kept, or null when the list is not usable. */
export async function saveNecropsies(input: unknown): Promise<number | null> {
  if (!Array.isArray(input)) return null;
  const items = input.filter(r => r && typeof r === 'object').map((r): MirrorNecropsy => {
    const status = text(r.reportStatus).toLowerCase();
    return {
      pathNo: text(r.pathNo, 40), vmacsNo: text(r.vmacsNo, 40), wrmdNo: text(r.wrmdNo, 40), species: text(r.species, 80),
      name: text(r.name, 80), dateDied: day(r.dateDied), outcome: text(r.outcome, 80),
      reportStatus: status === 'preliminary' || status === 'final' || status === 'addendum' ? status : '',
      pendingTests: text(r.pendingTests, 500), diagnoses: text(r.diagnoses, 5000), secondaryDx: text(r.secondaryDx, 5000),
      addendumDx: text(r.addendumDx, 5000), summary: text(r.summary, 5000), pathologist: text(r.pathologist, 120),
      dateReported: day(r.dateReported), vmacsUrl: link(r.vmacsUrl), wrmdUnconfirmed: !!r.wrmdUnconfirmed,
    };
  }).filter(r => r.pathNo || r.vmacsNo || r.wrmdNo || r.species);
  if (!items.length) return null;      // an empty list is a mistake on the other side, never "delete everything"
  await writeSnapshot(NECROPSY_KEY, items);
  return items.length;
}

/**
 * Stores the birds in care in WRMD. `readAt` is when WRMD itself was last read, so a reader that has stopped shows as an
 * old date even if the same list keeps being sent. Returns how many were kept, or null when the list is not usable.
 */
export async function saveWrmdBirds(input: unknown, readAt: unknown): Promise<number | null> {
  if (!Array.isArray(input)) return null;
  const items = input.filter(r => r && typeof r === 'object').map((r): WrmdBird => ({
    caseNo: wrmdKey(text(r.caseNo, 40)), species: text(r.species, 80), admitted: day(r.admitted),
    location: [text(r.area, 60), text(r.enclosure, 60)].filter(Boolean).join(' '),
    reason: text(r.reason, 300), diagnosis: text(r.diagnosis, 500), vmacsNo: text(r.vmacsNo, 40), url: link(r.url),
  })).filter(r => r.caseNo && r.species);
  if (!items.length) return null;
  const read = new Date(text(readAt));
  await writeSnapshot(WRMD_KEY, items, isNaN(read.getTime()) ? undefined : read);
  return items.length;
}

// ── Necropsies tab ──────────────────────────────────────────────────────────────────────────────

/**
 * What the Necropsies tab shows: the Control Board's list, plus the records typed here before it took over that are not
 * in it (kept, read-only, so nothing disappears). Until the first push, only those older records exist.
 */
export async function getNecropsyView(): Promise<{ updatedAt: string | null; records: MirrorNecropsy[]; earlier: MirrorNecropsy[] }> {
  const [mirror, typedHere] = await Promise.all([
    readSnapshot<MirrorNecropsy>(NECROPSY_KEY),
    db.select().from(necropsies).orderBy(desc(necropsies.dateDied)),
  ]);
  const records = [...(mirror?.items ?? [])].sort((a, b) => b.dateDied.localeCompare(a.dateDied));
  const vmacs = new Set(records.map(r => digits(r.vmacsNo)).filter(Boolean));
  const wrmd = new Set(records.map(r => wrmdKey(r.wrmdNo)).filter(Boolean));
  const earlier = typedHere
    .filter(n => !vmacs.has(digits(n.vmthId)) && !wrmd.has(wrmdKey(n.wrmdId)))
    .map((n): MirrorNecropsy => ({
      pathNo: '', vmacsNo: n.vmthId, wrmdNo: n.wrmdId || '', species: n.species, name: '', dateDied: n.dateDied, outcome: '',
      reportStatus: n.isFinal ? 'final' : 'preliminary', pendingTests: '', diagnoses: n.results || '', secondaryDx: '', addendumDx: '',
      summary: n.clinicalProblems ? `Clinical problems: ${n.clinicalProblems}` : '', pathologist: '', dateReported: '',
      vmacsUrl: link(n.necropsyLink), wrmdUnconfirmed: false,
    }));
  return { updatedAt: mirror?.asOf ?? null, records, earlier };
}

// ── New birds ───────────────────────────────────────────────────────────────────────────────────

type KnownCase = { caseNumber: string | null; wrmdCaseNumber: string | null; species: string; commonName: string | null; status: string; category: string };
export type NewWrmdBird = WrmdBird & { maybe: string };

/**
 * The WRMD birds that are not on the case list, newest first. Every case counts, whatever its status: a bird released
 * here must not come back as new. `maybe` names an open case of the same species that has no WRMD number yet, which may
 * be the same bird.
 */
export function newBirds(birds: WrmdBird[], cases: KnownCase[]): NewWrmdBird[] {
  const rehab = cases.filter(c => c.category === 'rehab');     // resident birds have their own WRMD account, same numbers
  const wrmd = new Set(rehab.map(c => wrmdKey(c.wrmdCaseNumber)).filter(Boolean));
  const vmacs = new Set(cases.map(c => digits(c.caseNumber)).filter(Boolean));
  const same = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
  return birds
    .filter(b => !wrmd.has(b.caseNo) && !(digits(b.vmacsNo) && vmacs.has(digits(b.vmacsNo))))
    .map(b => {
      const twin = rehab.find(c => c.status === 'active' && !wrmdKey(c.wrmdCaseNumber) && same(c.species) === same(b.species));
      return { ...b, maybe: twin ? twin.caseNumber || twin.commonName || twin.species : '' };
    })
    .sort((a, b) => b.admitted.localeCompare(a.admitted) || b.caseNo.localeCompare(a.caseNo, 'en', { numeric: true }));
}
