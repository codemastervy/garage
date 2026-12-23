import { addDays, dueList, isDay, KIND_LABEL, type Fill, type Job, type Reminder, type Vehicle } from './garage';
import { usePersisted } from './persist';

export interface Data {
  version: 1;
  vehicles: Vehicle[];
}
const KEY = 'garage.v1';

const text = (x: unknown) => (typeof x === 'string' ? x : '');
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const orNull = (x: unknown) => (num(x) ? x : null);
const list = <T,>(x: unknown) => (Array.isArray(x) ? (x as (Partial<T> | null)[]) : []).filter((v): v is Partial<T> => !!v && typeof v === 'object');

/**
 * Checks a backup (or what's stored) piece by piece, dropping entries that would break the sums, like a
 * fill-up with no date. Throws a readable error if it can't be used at all.
 */
export function validate(x: unknown): Data {
  const d = x as Partial<Data>;
  if (!d || typeof d !== 'object' || !Array.isArray(d.vehicles)) throw new Error("That file isn't a Garage backup.");
  const vehicles = d.vehicles.map((v): Vehicle => {
    if (typeof v?.id !== 'string' || typeof v.name !== 'string' || !Array.isArray(v.reminders) || !Array.isArray(v.fills) || !Array.isArray(v.jobs)) throw new Error('A vehicle in that file is damaged.');
    return {
      id: v.id,
      name: v.name,
      plate: text(v.plate),
      year: num(v.year) && v.year >= 1900 && v.year <= 2100 ? v.year : null,
      fuel: ['petrol', 'diesel', 'hybrid', 'ev'].includes(v.fuel) ? v.fuel : 'petrol',
      odo: num(v.odo) ? v.odo : 0,
      odoDate: isDay(v.odoDate) ? v.odoDate : today(),
      ...(v.notes ? { notes: text(v.notes) } : {}),
      reminders: list<Reminder>(v.reminders)
        .filter((r) => typeof r.id === 'string')
        .map((r) => {
          const kind = r.kind && r.kind in KIND_LABEL ? r.kind : 'other';
          return { id: r.id!, kind, label: text(r.label) || KIND_LABEL[kind], dueDate: isDay(r.dueDate) ? r.dueDate : null, dueKm: orNull(r.dueKm), everyMonths: orNull(r.everyMonths), everyKm: orNull(r.everyKm) };
        }),
      fills: list<Fill>(v.fills)
        .filter((f) => typeof f.id === 'string' && isDay(f.date) && num(f.odo) && num(f.amount))
        .map((f) => ({ id: f.id!, date: f.date!, odo: f.odo!, amount: f.amount!, cost: num(f.cost) ? f.cost : 0, full: f.full !== false })),
      jobs: list<Job>(v.jobs)
        .filter((j) => typeof j.id === 'string' && isDay(j.date))
        .map((j) => ({ id: j.id!, date: j.date!, odo: orNull(j.odo), cost: num(j.cost) ? j.cost : 0, what: text(j.what) || 'Work', ...(typeof j.reminderId === 'string' ? { reminderId: j.reminderId } : {}) })),
    };
  });
  return { version: 1, vehicles };
}

export const useData = () => usePersisted(KEY, validate, (): Data => ({ version: 1, vehicles: [] }));

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const money = (cents: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'NZD', currencyDisplay: 'narrowSymbol' }).format(cents / 100);
export const km = (n: number) => `${Math.round(n).toLocaleString()} km`;
export const nice = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

const esc = (t: string) => t.replace(/\\/g, '\\\\').replace(/[;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');
/** Lines over 75 bytes are folded, as the spec asks, without cutting a character in half. */
function fold(line: string) {
  const out: string[] = [];
  let cur = '';
  for (const ch of line) {
    if (new TextEncoder().encode(cur + ch).length > 75) {
      out.push(cur);
      cur = ' ';
    }
    cur += ch;
  }
  return [...out, cur].join('\r\n');
}

/**
 * Calendar file with an all-day event for each reminder, with an alert a week before. Ones that go by
 * distance use the day they're likely to come up. Ids stay the same, so importing again updates the
 * events in calendars that support it instead of adding copies.
 */
export function toIcs(vehicles: Vehicle[], now = today()): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Garage//EN', 'X-WR-CALNAME:Car reminders'];
  for (const v of vehicles)
    for (const { reminder: r, when, kmLeft } of dueList(v, now)) {
      if (!when) continue;
      const guess = when !== r.dueDate && kmLeft !== null;
      lines.push(
        'BEGIN:VEVENT',
        `UID:${r.id}@garage`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${when.replace(/-/g, '')}`,
        `DTEND;VALUE=DATE:${addDays(when, 1).replace(/-/g, '')}`,
        `SUMMARY:${esc(`${r.label} due${guess ? ' about now' : ''}: ${[v.name, v.plate].filter(Boolean).join(' ')}`)}`,
        ...(r.dueKm !== null ? [`DESCRIPTION:${esc(`Due at ${km(r.dueKm)}`)}`] : []),
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${esc(`${r.label} due in a week`)}`,
        'TRIGGER:-P7D',
        'END:VALARM',
        'END:VEVENT',
      );
    }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
