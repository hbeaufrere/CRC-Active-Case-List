/** One spelling for a WRMD number however it was typed ("2026-0188", "W26-188", "#26-188" → "26-188"); '' if it is not one. */
export function wrmdKey(v: string | null | undefined): string {
  const m = String(v || '').match(/^\D*(?:\d{2})?(\d{2})\s*-\s*0*(\d{1,6})\s*$/);
  return m ? `${m[1]}-${m[2]}` : '';
}

/** The bird's page in WRMD, from its number alone, so nobody has to paste a link. */
export function wrmdUrl(v: string | null | undefined): string {
  const key = wrmdKey(v);
  if (!key) return '';
  const [yy, n] = key.split('-');
  const year = 2000 + Number(yy) <= new Date().getFullYear() + 1 ? 2000 + Number(yy) : 1900 + Number(yy);
  return `https://wrmd.org/patients/continued?y=${year}&c=${n}`;
}

export const digits = (v: string | null | undefined) => String(v || '').replace(/\D/g, '');
