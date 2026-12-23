'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { NewWrmdBird } from '@/lib/control-board';
import { formatDate, formatDateTime } from '@/lib/utils';

/** Opens the birds in care in WRMD that are not on this list; the ticked ones are added in one click. */
export default function ImportWrmdButton() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<{ updatedAt: string | null; birds: NewWrmdBird[] } | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function open() {
    setData(null); setPicked(new Set()); setError('');
    dialog.current?.showModal();
    try {
      const res = await fetch('/api/wrmd/import', { cache: 'no-store' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      setData(body);
    } catch (e) {
      setError((e as Error).message || 'The WRMD birds could not be loaded');
    }
  }

  async function importPicked() {
    setSaving(true); setError('');
    try {
      const res = await fetch('/api/wrmd/import', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ caseNos: [...picked] }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      dialog.current?.close();
    } catch (e) {
      setError((e as Error).message || 'Not imported. Check your connection.');
    } finally {
      setSaving(false);
      router.refresh();
    }
  }

  function toggle(caseNo: string) {
    setPicked(prev => {
      const next = new Set(prev);
      if (!next.delete(caseNo)) next.add(caseNo);
      return next;
    });
  }

  const birds = data?.birds ?? [];
  const all = birds.length > 0 && picked.size === birds.length;

  return (
    <>
      <button
        onClick={open}
        className="px-4 py-2 bg-white text-blue-700 text-sm font-medium border border-blue-200 rounded-lg hover:bg-blue-50 transition-colors no-print"
      >
        Import new birds from WRMD
      </button>
      <dialog ref={dialog} aria-labelledby="wrmd-import-title" className="m-auto w-[min(44rem,calc(100vw-2rem))] max-h-[85vh] rounded-xl p-0 shadow-xl backdrop:bg-black/40">
        <div className="flex flex-col max-h-[85vh] text-sm text-slate-700">
          <div className="p-4 border-b border-slate-200">
            <h2 id="wrmd-import-title" className="text-lg font-semibold text-slate-800">New birds in WRMD</h2>
            <p className="text-slate-500">
              In care in WRMD and not on this list yet. Tick the birds to follow.
              {data?.updatedAt && <> WRMD read {formatDateTime(data.updatedAt)}.</>}
            </p>
          </div>

          <div className="overflow-y-auto flex-1">
            {!data && !error && <p className="p-6 text-center text-slate-500">Loading…</p>}
            {data && !data.updatedAt && <p className="p-6 text-center text-slate-500">The WRMD birds have not been received yet. Beaufrère needs to switch on the update.</p>}
            {data?.updatedAt && !birds.length && <p className="p-6 text-center text-slate-500">Every bird in care in WRMD is already on this list.</p>}
            {birds.length > 0 && (
              <ul className="divide-y divide-slate-100">
                <li>
                  <label className="flex items-center gap-3 px-4 py-2 bg-slate-50 cursor-pointer">
                    <input type="checkbox" checked={all} onChange={() => setPicked(all ? new Set() : new Set(birds.map(b => b.caseNo)))} className="w-4 h-4" />
                    Select all {birds.length}
                  </label>
                </li>
                {birds.map(b => (
                  <li key={b.caseNo}>
                    <label className="flex items-start gap-3 px-4 py-3 hover:bg-slate-50 cursor-pointer">
                      <input type="checkbox" checked={picked.has(b.caseNo)} onChange={() => toggle(b.caseNo)} className="w-4 h-4 mt-0.5" />
                      <span className="min-w-0">
                        <span className="font-medium text-slate-800">{b.species}</span> <span className="text-slate-500">{b.caseNo}</span>
                        <span className="block text-slate-500">
                          {[b.admitted && `Admitted ${formatDate(b.admitted)}`, b.location, b.diagnosis || b.reason].filter(Boolean).join(' · ')}
                        </span>
                        {b.maybe && <span className="block text-amber-700">Check first: may be the {b.species} already listed without a WRMD number ({b.maybe})</span>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="p-4 border-t border-slate-200 flex items-center justify-end gap-3">
            {error && <span role="alert" className="text-red-700 mr-auto">{error}</span>}
            <button onClick={() => dialog.current?.close()} className="px-4 py-2 border border-slate-300 rounded-lg hover:bg-slate-50">Cancel</button>
            <button onClick={importPicked} disabled={!picked.size || saving} className="px-4 py-2 bg-blue-700 text-white font-medium rounded-lg hover:bg-blue-800 disabled:opacity-50">
              {saving ? 'Importing…' : `Import ${picked.size || ''} ${picked.size === 1 ? 'bird' : 'birds'}`.replace('  ', ' ')}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
