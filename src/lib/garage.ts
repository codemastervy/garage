/**
 * Vehicles, what's due (WOF, rego, service, RUC…) by date or by odometer, fuel economy and running costs.
 * Dates are "YYYY-MM-DD"; distances in km; money in cents.
 */

export type ReminderKind = 'wof' | 'rego' | 'service' | 'ruc' | 'insurance' | 'tyres' | 'other';
export const KIND_LABEL: Record<ReminderKind, string> = {
  wof: 'WOF',
  rego: 'Registration',
  service: 'Service',
  ruc: 'Road user charges',
  insurance: 'Insurance',
  tyres: 'Tyres',
  other: 'Other',
};

export interface Reminder {
  id: string;
  kind: ReminderKind;
  label: string;
  dueDate: string | null;
  dueKm: number | null;
  /** When done, the next one is this many months / km later. */
  everyMonths: number | null;
  everyKm: number | null;
}

export interface Fill {
  id: string;
  date: string;
  odo: number;
  /** Litres, or kWh for an EV. */
  amount: number;
  cost: number;
  /** Filled to the top: needed to work out economy. */
  full: boolean;
}

export interface Job {
  id: string;
  date: string;
  odo: number | null;
  cost: number;
  what: string;
  /** Which reminder this completed, if any. */
  reminderId?: string;
}

export interface Vehicle {
  id: string;
  name: string;
  plate: string;
  year: number | null;
  fuel: 'petrol' | 'diesel' | 'hybrid' | 'ev';
  odo: number;
  odoDate: string;
  /** Tyre size and pressures, policy number, where the spare key is. */
  notes?: string;
  reminders: Reminder[];
  fills: Fill[];
  jobs: Job[];
}

const toUtc = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** A real calendar date in a sensible year. Anything else would break the sums. */
export const isDay = (x: unknown): x is string => typeof x === 'string' && /^(19|20)\d{2}-\d{2}-\d{2}$/.test(x) && fromUtc(toUtc(x)) === x;
export const daysBetween = (a: string, b: string) => Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
export const addDays = (d: string, n: number) => fromUtc(toUtc(d) + n * 86_400_000);
export function addMonths(d: string, n: number) {
  const y = +d.slice(0, 4);
  const m = +d.slice(5, 7) - 1 + n;
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12;
  const last = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
  return fromUtc(Date.UTC(yy, mm, Math.min(+d.slice(8, 10), last)));
}

/** Every odometer reading we know of, oldest first. */
export function readings(v: Vehicle): { date: string; odo: number }[] {
  const all = [{ date: v.odoDate, odo: v.odo }, ...v.fills.map((f) => ({ date: f.date, odo: f.odo })), ...v.jobs.filter((j) => j.odo !== null).map((j) => ({ date: j.date, odo: j.odo! }))];
  return all.sort((a, b) => a.date.localeCompare(b.date) || a.odo - b.odo);
}

/** The latest odometer reading. */
export const currentOdo = (v: Vehicle) => Math.max(...readings(v).map((r) => r.odo));

/** Average km a day, from the readings (needs at least two weeks of them). */
export function kmPerDay(v: Vehicle): number | null {
  const r = readings(v);
  if (r.length < 2) return null;
  const first = r[0]!;
  const last = r.reduce((a, b) => (b.date > a.date || (b.date === a.date && b.odo > a.odo) ? b : a));
  const days = daysBetween(first.date, last.date);
  if (days < 14 || last.odo <= first.odo) return null;
  return (last.odo - first.odo) / days;
}

export type Status = 'overdue' | 'soon' | 'ok';
export interface Due {
  reminder: Reminder;
  status: Status;
  daysLeft: number | null;
  kmLeft: number | null;
  /** When it's likely due: the date, or when the km will be reached at the usual rate, whichever is first. */
  when: string | null;
}

/** What's due for each reminder, most urgent first. "Soon" is within 30 days or 1,000 km. */
export function dueList(v: Vehicle, today: string): Due[] {
  const odo = currentOdo(v);
  const rate = kmPerDay(v);
  return v.reminders
    .map((r): Due => {
      const daysLeft = r.dueDate ? daysBetween(today, r.dueDate) : null;
      const kmLeft = r.dueKm !== null ? r.dueKm - odo : null;
      // further than ten years off at the usual rate isn't worth guessing at
      const inDays = kmLeft !== null && rate ? Math.floor(kmLeft / rate) : null;
      const byKm = inDays !== null && Math.abs(inDays) <= 3650 ? addDays(today, inDays) : null;
      const when = [r.dueDate, byKm].filter((x): x is string => !!x).sort()[0] ?? null;
      const overdue = (daysLeft !== null && daysLeft < 0) || (kmLeft !== null && kmLeft < 0);
      const soon = (daysLeft !== null && daysLeft <= 30) || (kmLeft !== null && kmLeft <= 1000) || (when !== null && daysBetween(today, when) <= 30);
      return { reminder: r, status: overdue ? 'overdue' : soon ? 'soon' : 'ok', daysLeft, kmLeft, when };
    })
    .sort((a, b) => ['overdue', 'soon', 'ok'].indexOf(a.status) - ['overdue', 'soon', 'ok'].indexOf(b.status) || (a.when ?? '9999').localeCompare(b.when ?? '9999'));
}

/**
 * How many months a WOF lasts, from the year a car was first registered anywhere and the day it passes.
 * Until 31 October 2026: 6 months if registered before 2000, otherwise 12. From 1 November 2026: 12, or
 * 24 for cars up to 14 years old registered from 1 November 2019 (from 1 November 2027, registered from
 * 1 November 2013). Only the year is known here, so the cut-off years themselves get the shorter answer.
 * The date on the label always wins, which is why the app asks for it.
 */
export function wofMonths(year: number | null, on: string): number {
  if (on < '2026-11-01') return year !== null && year < 2000 ? 6 : 12;
  if (year === null) return 12;
  const from = on < '2027-11-01' ? 2020 : 2014;
  return year >= from && +on.slice(0, 4) - year < 14 ? 24 : 12;
}

/** The date a reminder should move to if it's done on `date`; null if it doesn't repeat by date. */
export function nextDate(v: Vehicle, r: Reminder, date: string): string | null {
  if (!r.everyMonths) return null;
  if (r.kind === 'wof') {
    // Follow the current rule, unless the interval was set by hand to something the app wouldn't have filled in.
    const ours = [wofMonths(v.year, '2026-10-31'), wofMonths(v.year, date)].includes(r.everyMonths);
    const months = ours ? wofMonths(v.year, date) : r.everyMonths;
    // Passing up to 14 days early keeps the old date. Earlier than that, or late, it runs from the day it passed.
    const early = r.dueDate ? daysBetween(date, r.dueDate) : -1;
    return addMonths(early >= 0 && early <= 14 ? r.dueDate! : date, months);
  }
  // Rego, insurance and the like carry on from their expiry date; a service or tyres from when it was done.
  const fromExpiry = r.dueDate && r.kind !== 'service' && r.kind !== 'tyres';
  return addMonths(fromExpiry ? r.dueDate! : date, r.everyMonths);
}

/** Mark a reminder done: logs the job and moves the reminder on, to `due` if given (from the new label), or by its interval. */
export function complete(v: Vehicle, reminderId: string, job: Omit<Job, 'id' | 'reminderId'>, due?: string | null): Vehicle {
  const r = v.reminders.find((x) => x.id === reminderId);
  if (!r) return v;
  const next: Reminder = {
    ...r,
    dueDate: due !== undefined ? due : nextDate(v, r, job.date),
    // Road user charges are bought in blocks that follow on from the last one; a service counts from when it was done.
    dueKm: !r.everyKm ? null : r.kind === 'ruc' && r.dueKm !== null ? r.dueKm + r.everyKm : job.odo !== null ? job.odo + r.everyKm : r.dueKm !== null ? r.dueKm + r.everyKm : null,
  };
  return { ...v, reminders: v.reminders.map((x) => (x.id === r.id ? next : x)), jobs: [{ ...job, id: crypto.randomUUID(), reminderId }, ...v.jobs] };
}

/** Everything due soon or overdue across all vehicles, most urgent first. */
export function needsAttention(vehicles: Vehicle[], today: string) {
  return vehicles.flatMap((v) => dueList(v, today).filter((d) => d.status !== 'ok').map((d) => ({ v, d }))).sort((a, b) => Number(b.d.status === 'overdue') - Number(a.d.status === 'overdue') || (a.d.when ?? '9999').localeCompare(b.d.when ?? '9999'));
}

/** How much worse (as a fraction) the latest tank was than the ones before, if it's 15% or more; a hint to check tyres or book a service. */
export function thirstier(e: Economy): number | null {
  const past = e.stretches.slice(0, -1);
  if (past.length < 3) return null;
  const usual = past.reduce((s, x) => s + x.per100, 0) / past.length;
  const more = e.stretches.at(-1)!.per100 / usual - 1;
  return more >= 0.15 ? more : null;
}

/** All fills and work as a spreadsheet, newest first. Text a spreadsheet would run as a formula is made plain. */
export function historyCsv(v: Vehicle): string {
  const cell = (s: string) => `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  const unit = v.fuel === 'ev' ? 'kWh' : 'L';
  const rows = [
    ...v.fills.map((f) => [f.date, v.fuel === 'ev' ? 'Charge' : 'Fuel', cell(`${f.amount} ${unit}${f.full ? '' : ' (part fill)'}`), f.odo, (f.cost / 100).toFixed(2)]),
    ...v.jobs.map((j) => [j.date, 'Work', cell(j.what), j.odo ?? '', (j.cost / 100).toFixed(2)]),
  ].sort((a, b) => String(b[0]).localeCompare(String(a[0])));
  return ['Date,Type,Details,Odometer,Cost', ...rows.map((r) => r.join(','))].join('\r\n') + '\r\n';
}

/** "45.20", "$1,250" in cents; null if it isn't an amount. */
export function parseCents(s: string): number | null {
  const t = s.replace(/[$,\s]/g, '');
  return /^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(t) ? Math.round(Number(t) * 100) : null;
}

export interface Economy {
  /** L/100 km (or kWh/100 km). */
  per100: number | null;
  /** Each full-to-full stretch, for a chart. */
  stretches: { date: string; per100: number }[];
  costPerKm: number | null;
}

/** Economy from full-tank fills: everything put in since the previous full tank, over the distance between. */
export function economy(fills: Fill[]): Economy {
  const sorted = [...fills].sort((a, b) => a.odo - b.odo);
  const stretches: { date: string; per100: number }[] = [];
  let lastFull: Fill | null = null;
  let since = 0;
  let totalAmount = 0;
  let totalKm = 0;
  for (const f of sorted) {
    if (lastFull) since += f.amount;
    if (f.full) {
      if (lastFull && f.odo > lastFull.odo) {
        const km = f.odo - lastFull.odo;
        stretches.push({ date: f.date, per100: (since / km) * 100 });
        totalAmount += since;
        totalKm += km;
      }
      lastFull = f;
      since = 0;
    }
  }
  const span = sorted.length > 1 ? sorted[sorted.length - 1]!.odo - sorted[0]!.odo : 0;
  const costExFirst = sorted.slice(1).reduce((s, f) => s + f.cost, 0);
  return { per100: totalKm ? (totalAmount / totalKm) * 100 : null, stretches, costPerKm: span > 0 ? costExFirst / span : null };
}

/** Spending per month over the last `months` months (fuel and work separately), oldest first. */
export function monthlyCosts(v: Vehicle, today: string, months = 12) {
  const out: { month: string; fuel: number; work: number }[] = [];
  for (let i = months - 1; i >= 0; i--) out.push({ month: addMonths(today.slice(0, 7) + '-01', -i).slice(0, 7), fuel: 0, work: 0 });
  const at = (d: string) => out.find((m) => m.month === d.slice(0, 7));
  for (const f of v.fills) {
    const m = at(f.date);
    if (m) m.fuel += f.cost;
  }
  for (const j of v.jobs) {
    const m = at(j.date);
    if (m) m.work += j.cost;
  }
  return out;
}

export function newVehicle(p: { name: string; plate: string; year: number | null; fuel: Vehicle['fuel']; odo: number; today: string; wofDate?: string | null; regoDate?: string | null }): Vehicle {
  const r = (kind: ReminderKind, dueDate: string | null, everyMonths: number | null, dueKm: number | null = null, everyKm: number | null = null): Reminder => ({
    id: crypto.randomUUID(),
    kind,
    label: KIND_LABEL[kind],
    dueDate,
    dueKm,
    everyMonths,
    everyKm,
  });
  const reminders = [r('wof', p.wofDate ?? null, wofMonths(p.year, p.today)), r('rego', p.regoDate ?? null, 12)];
  if (p.fuel === 'ev') reminders.push(r('service', addMonths(p.today, 12), 12, null, null));
  else reminders.push(r('service', addMonths(p.today, 12), 12, p.odo + 10000, 10000));
  if (p.fuel === 'diesel' || p.fuel === 'ev') reminders.push(r('ruc', null, null, p.odo + 1000, 1000));
  return { id: crypto.randomUUID(), name: p.name, plate: p.plate.toUpperCase(), year: p.year, fuel: p.fuel, odo: p.odo, odoDate: p.today, reminders, fills: [], jobs: [] };
}
