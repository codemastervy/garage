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
  reminders: Reminder[];
  fills: Fill[];
  jobs: Job[];
}

const toUtc = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);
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
      const byKm = kmLeft !== null && rate ? addDays(today, Math.floor(kmLeft / rate)) : null;
      const when = [r.dueDate, byKm].filter((x): x is string => !!x).sort()[0] ?? null;
      const overdue = (daysLeft !== null && daysLeft < 0) || (kmLeft !== null && kmLeft < 0);
      const soon = (daysLeft !== null && daysLeft <= 30) || (kmLeft !== null && kmLeft <= 1000) || (when !== null && daysBetween(today, when) <= 30);
      return { reminder: r, status: overdue ? 'overdue' : soon ? 'soon' : 'ok', daysLeft, kmLeft, when };
    })
    .sort((a, b) => ['overdue', 'soon', 'ok'].indexOf(a.status) - ['overdue', 'soon', 'ok'].indexOf(b.status) || (a.when ?? '9999').localeCompare(b.when ?? '9999'));
}

/** Mark a reminder done: logs the job and moves the reminder on by its interval (or clears it). */
export function complete(v: Vehicle, reminderId: string, job: Omit<Job, 'id' | 'reminderId'>): Vehicle {
  const r = v.reminders.find((x) => x.id === reminderId);
  if (!r) return v;
  const next: Reminder = {
    ...r,
    dueDate: r.everyMonths ? addMonths(r.dueDate && r.kind !== 'service' ? r.dueDate : job.date, r.everyMonths) : null,
    dueKm: r.everyKm && job.odo !== null ? job.odo + r.everyKm : r.everyKm && r.dueKm !== null ? r.dueKm + r.everyKm : null,
  };
  // WOF, rego and insurance renew from their expiry date (if renewed early you don't lose time); a service from when it was done.
  return { ...v, reminders: v.reminders.map((x) => (x.id === r.id ? next : x)), jobs: [{ ...job, id: crypto.randomUUID(), reminderId }, ...v.jobs] };
}

/**
 * How often a WOF is needed under the usual NZ rules: every 6 months for cars first registered before 2000,
 * otherwise every 12 months (new cars get their first at 3 years old). Check NZTA if unsure.
 */
export const wofMonths = (firstRegistered: number | null) => (firstRegistered !== null && firstRegistered < 2000 ? 6 : 12);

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
  const reminders = [r('wof', p.wofDate ?? null, wofMonths(p.year)), r('rego', p.regoDate ?? null, 12)];
  if (p.fuel === 'ev') reminders.push(r('service', addMonths(p.today, 12), 12, null, null));
  else reminders.push(r('service', addMonths(p.today, 12), 12, p.odo + 10000, 10000));
  if (p.fuel === 'diesel' || p.fuel === 'ev') reminders.push(r('ruc', null, null, p.odo + 1000, 1000));
  return { id: crypto.randomUUID(), name: p.name, plate: p.plate.toUpperCase(), year: p.year, fuel: p.fuel, odo: p.odo, odoDate: p.today, reminders, fills: [], jobs: [] };
}
