import { db } from '@/db';
import { sql } from 'drizzle-orm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rowsOf = (r: any): any[] => (r?.rows ?? []);

const quoteIdent = (name: string) => `"${name.replace(/"/g, '""')}"`;

const TEMP_COLUMN = 'case_number_optional_tmp';

let caseNumberOptional = false;

async function caseNumberIsRequired(): Promise<boolean> {
  const cols = rowsOf(await db.run(sql`SELECT name, "notnull" AS required FROM pragma_table_info('cases')`));
  const col = cols.find(c => c.name === 'case_number');
  if (!col) throw new Error('The cases table has no case_number column');
  return Number(col.required) === 1;
}

/**
 * Lets a case be saved without a VMACS number on a database that was created when the number was mandatory.
 *
 * The hosted database has no manual migration step (see lib/annual-exams.ts), so the column is relaxed the first time
 * someone actually saves a case with no VMACS number. SQLite cannot drop NOT NULL in place, and the usual answer —
 * rebuilding the whole table — would mean dropping a table that case_history points at. Swapping just the column avoids
 * that: add a nullable copy, fill it, drop the old column, rename the copy back. Every other column, row and foreign key
 * is left exactly as it was, and the statements run in one transaction, so a failure changes nothing.
 *
 * The unique index on the number is put back afterwards, so two cases still cannot share a VMACS number; cases with no
 * number do not collide with each other because SQLite treats NULLs as distinct.
 */
export async function ensureCaseNumberOptional(): Promise<void> {
  if (caseNumberOptional) return;

  if (!(await caseNumberIsRequired())) {
    caseNumberOptional = true;
    return;
  }

  // A column cannot be dropped while an index uses it, so those indexes are removed and re-created around the swap.
  const indexes = rowsOf(await db.run(sql`SELECT name, origin FROM pragma_index_list('cases')`));
  const toRecreate: { name: string; ddl: string }[] = [];
  for (const index of indexes) {
    const name = String(index.name);
    const columns = rowsOf(await db.run(sql`SELECT name FROM pragma_index_info(${name})`));
    if (!columns.some(c => c.name === 'case_number')) continue;

    // Origin 'c' is a CREATE INDEX statement. Anything else is a constraint written into the table definition itself,
    // which cannot be dropped without rebuilding the table — stop rather than attempt that automatically.
    if (index.origin !== 'c') {
      throw new Error('case_number is part of a table constraint; the database needs a manual migration');
    }
    const master = rowsOf(await db.run(sql`SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ${name}`));
    const ddl = master[0]?.sql ? String(master[0].sql) : '';
    if (!ddl) throw new Error(`Could not read the definition of index ${name}`);
    toRecreate.push({ name, ddl });
  }

  await db.$client.batch(
    [
      ...toRecreate.map(i => `DROP INDEX ${quoteIdent(i.name)}`),
      `ALTER TABLE cases ADD COLUMN ${TEMP_COLUMN} TEXT`,
      `UPDATE cases SET ${TEMP_COLUMN} = case_number`,
      `ALTER TABLE cases DROP COLUMN case_number`,
      `ALTER TABLE cases RENAME COLUMN ${TEMP_COLUMN} TO case_number`,
      // The column has its old name back, so the original index definitions apply unchanged.
      ...toRecreate.map(i => i.ddl),
    ],
    'write'
  );

  if (await caseNumberIsRequired()) {
    throw new Error('case_number is still required after the upgrade');
  }
  caseNumberOptional = true;
}
