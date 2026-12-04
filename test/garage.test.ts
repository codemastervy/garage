import { describe, expect, it } from 'vitest';
import { addMonths, complete, currentOdo, dueList, economy, kmPerDay, monthlyCosts, newVehicle, wofMonths, type Fill, type Vehicle } from '../src/lib/garage';

const fill = (date: string, odo: number, amount: number, cost: number, full = true): Fill => ({ id: date + odo, date, odo, amount, cost, full });
const car = (): Vehicle => newVehicle({ name: 'Corolla', plate: 'abc123', year: 2012, fuel: 'petrol', odo: 100_000, today: '2026-06-01', wofDate: '2026-12-20', regoDate: '2027-03-01' });

describe('dates and rules', () => {
  it('adds months, keeping to the end of short months', () => {
    expect(addMonths('2026-08-31', 6)).toBe('2027-02-28');
    expect(addMonths('2026-12-04', -11)).toBe('2026-01-04');
  });
  it('knows WOF intervals', () => {
    expect(wofMonths(1998)).toBe(6);
    expect(wofMonths(2012)).toBe(12);
  });
  it('sets up a new car with the usual reminders', () => {
    const v = car();
    expect(v.plate).toBe('ABC123');
    expect(v.reminders.map((r) => r.kind)).toEqual(['wof', 'rego', 'service']);
    expect(newVehicle({ name: 'Leaf', plate: 'EV1', year: 2020, fuel: 'ev', odo: 5000, today: '2026-06-01' }).reminders.find((r) => r.kind === 'ruc')?.dueKm).toBe(6000);
  });
});

describe('what is due', () => {
  it('uses the date, or the km at the usual rate, whichever comes first', () => {
    const v = { ...car(), fills: [fill('2026-06-01', 100_000, 40, 10000), fill('2026-11-28', 109_000, 40, 10000)] };
    expect(currentOdo(v)).toBe(109_000);
    expect(Math.round(kmPerDay(v)!)).toBe(50);
    const due = dueList(v, '2026-12-04');
    const service = due.find((d) => d.reminder.kind === 'service')!;
    expect(service.kmLeft).toBe(1000);
    expect(service.status).toBe('soon');
    expect(service.when).toBe('2026-12-24'); // 1000 km at 50 km a day = 20 days
    const wof = due.find((d) => d.reminder.kind === 'wof')!;
    expect(wof).toMatchObject({ daysLeft: 16, status: 'soon' });
    expect(due.find((d) => d.reminder.kind === 'rego')!.status).toBe('ok');
    expect(dueList(v, '2026-12-25')[0]!.status).toBe('overdue');
  });
  it('completing moves it on: WOF from its expiry, service from when it was done', () => {
    let v = car();
    const wof = v.reminders.find((r) => r.kind === 'wof')!;
    v = complete(v, wof.id, { date: '2026-12-10', odo: 108_000, cost: 6500, what: 'WOF' });
    expect(v.reminders.find((r) => r.kind === 'wof')!.dueDate).toBe('2027-12-20');
    expect(v.jobs[0]).toMatchObject({ what: 'WOF', reminderId: wof.id, cost: 6500 });
    const service = v.reminders.find((r) => r.kind === 'service')!;
    v = complete(v, service.id, { date: '2026-12-10', odo: 108_500, cost: 30000, what: 'Service' });
    expect(v.reminders.find((r) => r.kind === 'service')).toMatchObject({ dueDate: '2027-12-10', dueKm: 118_500 });
  });
});

describe('economy and costs', () => {
  it('works out L/100km between full tanks, counting part fills in between', () => {
    const e = economy([fill('2026-01-01', 1000, 40, 0), fill('2026-01-10', 1300, 10, 2500, false), fill('2026-01-20', 1500, 25, 6000), fill('2026-02-01', 2000, 35, 8000)]);
    expect(e.stretches.map((s) => +s.per100.toFixed(3))).toEqual([7, 7]);
    expect(e.per100).toBeCloseTo(7);
    expect(e.costPerKm).toBeCloseTo(16.5); // cents a km, not counting the first fill
    expect(economy([fill('2026-01-01', 1000, 40, 1000)]).per100).toBeNull();
  });
  it('totals each month', () => {
    const v = { ...car(), fills: [fill('2026-11-02', 1, 1, 9000), fill('2026-12-01', 2, 1, 8000)], jobs: [{ id: 'j', date: '2026-12-03', odo: null, cost: 6500, what: 'WOF' }] };
    const m = monthlyCosts(v, '2026-12-04', 3);
    expect(m).toEqual([
      { month: '2026-10', fuel: 0, work: 0 },
      { month: '2026-11', fuel: 9000, work: 0 },
      { month: '2026-12', fuel: 8000, work: 6500 },
    ]);
  });
});
