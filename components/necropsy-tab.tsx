'use client';

import { Fragment, useMemo, useState } from 'react';
import type { MirrorNecropsy } from '@/lib/control-board';
import type { SortDirection } from '@/types';
import { compareCaseNumbers, formatDate, formatDateTime } from '@/lib/utils';

type Column = 'dateDied' | 'species' | 'reportStatus' | 'wrmdNo';

const STATUS: Record<string, { label: string; style: string }> = {
  preliminary: { label: 'Preliminary', style: 'bg-yellow-100 text-yellow-800' },
  final: { label: 'Final', style: 'bg-green-100 text-green-800' },
  addendum: { label: 'Final + addendum', style: 'bg-green-100 text-green-800' },
};
const STATUS_ORDER = ['', 'preliminary', 'final', 'addendum'];

/** View only: the list is Dr. Beaufrère's, sent here by the CRC Control Board. Nothing on this tab can be changed. */
export default function NecropsyTab({ updatedAt, records, earlier }: { updatedAt: string | null; records: MirrorNecropsy[]; earlier: MirrorNecropsy[] }) {
  return (
    <div className="space-y-4">
      <div className="bg-blue-50 border border-blue-100 rounded-lg px-4 py-3 text-sm text-slate-700">
        <span className="font-semibold">For information only.</span> Beaufrère automatically updates this list; there is nothing to enter here.
        {updatedAt && <span className="text-slate-500"> Last update: {formatDateTime(updatedAt)}.</span>}
      </div>
      {updatedAt ? (
        <>
          <NecropsyTable rows={records} />
          {earlier.length > 0 && (
            <details className="bg-white rounded-lg border border-slate-200 p-3">
              <summary className="text-sm text-slate-600 cursor-pointer">Older entries typed in this app, not in the list above ({earlier.length})</summary>
              <div className="mt-3"><NecropsyTable rows={earlier} /></div>
            </details>
          )}
        </>
      ) : (
        <NecropsyTable rows={earlier} />
      )}
    </div>
  );
}

function NecropsyTable({ rows }: { rows: MirrorNecropsy[] }) {
  const [sort, setSort] = useState<{ column: Column; direction: SortDirection }>({ column: 'dateDied', direction: 'desc' });
  const [open, setOpen] = useState<number | null>(null);
  const [q, setQ] = useState('');

  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const flip = sort.direction === 'desc' ? -1 : 1;
    return rows
      .map((r, id) => ({ ...r, id }))
      .filter(r => {
        const hay = `${r.pathNo} ${r.vmacsNo} ${r.wrmdNo} ${r.species} ${r.name} ${r.diagnoses} ${r.secondaryDx} ${r.addendumDx} ${r.summary}`.toLowerCase();
        return words.every(w => hay.includes(w));
      })
      .sort((a, b) => {
        if (sort.column === 'wrmdNo') return a.wrmdNo && b.wrmdNo ? flip * compareCaseNumbers(a.wrmdNo, b.wrmdNo) : compareCaseNumbers(a.wrmdNo, b.wrmdNo);
        if (sort.column === 'reportStatus') return flip * (STATUS_ORDER.indexOf(a.reportStatus) - STATUS_ORDER.indexOf(b.reportStatus));
        return flip * a[sort.column].localeCompare(b[sort.column]);
      });
  }, [rows, q, sort]);

  if (!rows.length) {
    return <div className="text-center py-12 bg-white rounded-lg border border-slate-200 text-slate-500">No necropsy records</div>;
  }

  const th = 'px-3 py-3 text-left font-semibold text-slate-600';
  const header = (column: Column, label: string, extra = '') => (
    <th className={`${th} ${extra}`} aria-sort={sort.column !== column ? 'none' : sort.direction === 'asc' ? 'ascending' : 'descending'}>
      <button
        onClick={() => setSort(s => ({ column, direction: s.column === column && s.direction === 'asc' ? 'desc' : 'asc' }))}
        className={`font-semibold hover:text-blue-700 ${sort.column === column ? 'text-blue-700' : ''}`}
      >
        {label} {sort.column === column ? (sort.direction === 'asc' ? '↑' : '↓') : ''}
      </button>
    </th>
  );

  return (
    <div className="space-y-3">
      <input
        value={q}
        onChange={e => setQ(e.target.value)}
        placeholder="Search diagnoses, species, numbers…"
        aria-label="Search necropsies"
        className="w-full sm:max-w-md px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-500 outline-none"
      />
      <div className="bg-white rounded-lg border border-slate-200 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200">
              {header('dateDied', 'Date')}
              {header('species', 'Species')}
              {header('wrmdNo', 'WRMD #', 'hidden sm:table-cell')}
              <th className={`${th} hidden md:table-cell`}>VMACS #</th>
              <th className={th}>Diagnoses</th>
              {header('reportStatus', 'Report')}
            </tr>
          </thead>
          <tbody>
            {shown.map(r => {
              const lines = r.diagnoses.split('\n').map(l => l.trim()).filter(Boolean);
              const isOpen = open === r.id;
              return (
                <Fragment key={r.id}>
                  <tr onClick={() => setOpen(isOpen ? null : r.id)} className="border-b border-slate-100 hover:bg-slate-50 cursor-pointer align-top">
                    <td className="px-3 py-3 whitespace-nowrap">{formatDate(r.dateDied) || '—'}</td>
                    <td className="px-3 py-3">
                      <button aria-expanded={isOpen} className="text-left text-blue-700 font-medium">{r.species || '—'}</button>
                      {r.name && <div className="text-xs text-slate-400">{r.name}</div>}
                    </td>
                    <td className="px-3 py-3 hidden sm:table-cell text-slate-600 whitespace-nowrap">
                      {r.wrmdNo || '—'}
                      {r.wrmdUnconfirmed && <span className="text-xs text-amber-700" title="Matched by species and date, not confirmed yet"> (to confirm)</span>}
                    </td>
                    <td className="px-3 py-3 hidden md:table-cell text-slate-600 whitespace-nowrap">{r.vmacsNo || '—'}</td>
                    <td className="px-3 py-3 text-slate-600">
                      {lines[0] || '—'}
                      {lines.length > 1 && !isOpen && <span className="text-xs text-slate-400"> +{lines.length - 1} more</span>}
                    </td>
                    <td className="px-3 py-3">
                      {r.reportStatus ? (
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${STATUS[r.reportStatus].style}`}>{STATUS[r.reportStatus].label}</span>
                      ) : '—'}
                      {r.pendingTests && <div className="text-xs text-amber-700 mt-1">Tests pending</div>}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="border-b border-slate-100 bg-slate-50">
                      <td colSpan={6} className="px-4 py-4">
                        <div className="grid gap-4 md:grid-cols-3">
                          <div className="md:col-span-2 space-y-3">
                            <Detail label="Diagnoses" value={r.diagnoses} />
                            <Detail label="Secondary diagnoses" value={r.secondaryDx} />
                            <Detail label="Addendum" value={r.addendumDx} />
                            <Detail label="Summary" value={r.summary} />
                          </div>
                          <div className="space-y-3">
                            <Detail label="Pathology #" value={r.pathNo} />
                            <Detail label="WRMD #" value={r.wrmdNo} />
                            <Detail label="VMACS #" value={r.vmacsNo} />
                            <Detail label="Outcome" value={r.outcome} />
                            <Detail label="Pathologist" value={r.pathologist} />
                            <Detail label="Reported" value={formatDate(r.dateReported)} />
                            <Detail label="Tests pending" value={r.pendingTests} />
                            {r.vmacsUrl && (
                              <a href={r.vmacsUrl} target="_blank" rel="noopener noreferrer" className="inline-block text-blue-700 hover:underline">Open the report &#8599;</a>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {!shown.length && <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-500">No necropsy matches the search</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div>
      <div className="text-xs font-semibold text-slate-500">{label}</div>
      <div className="text-slate-700 whitespace-pre-line">{value}</div>
    </div>
  );
}
