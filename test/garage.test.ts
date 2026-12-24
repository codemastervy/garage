import { describe, expect, it } from 'vitest';
import { addMonths, complete, currentOdo, dueList, economy, historyCsv, isDay, kmPerDay, monthlyCosts, needsAttention, newVehicle, nextDate, parseCents, thirstier, wofMonths, type Fill, type Vehicle } from '../src/lib/garage';
import { toIcs, validate } from '../src/lib/store';

const fill = (date: string, odo: number, amount: number, cost: number, full = true): Fill => ({ id: date + odo, date, odo, amount, cost, full });
const car = (): Vehicle => newVehicle({ name: 'Corolla', plate: 'abc123', year: 2012, fuel: 'petrol', odo: 100_000, today: '2026-06-01', wofDate: '2026-12-20', regoDate: '2027-03-01' });

describe('dates and rules', () => {
  it('adds months, keeping to the end of short months', () => {
    expect(addMonths('2026-08-31', 6)).toBe('2027-02-28');
    expect(addMonths('2026-12-04', -11)).toBe('2026-01-04');
  });
  it('knows WOF intervals before and after the rules changed', () => {
    expect([1998, 2012, 2021, null].map((y) => wofMonths(y, '2026-10-31'))).toEqual([6, 12, 12, 12]);
    // from 1 Nov 2026: yearly at most, two-yearly if registered from 1 Nov 2019 (2019 itself is unclear, so the shorter one)
    expect([1998, 2012, 2016, 2019, 2021, null].map((y) => wofMonths(y, '2026-12-24'))).toEqual([12, 12, 12, 12, 24, 12]);
    // from 1 Nov 2027: two-yearly if registered from 1 Nov 2013, until 14 years old
    expect([2012, 2013, 2014, 2016, 2021].map((y) => wofMonths(y, '2027-11-01'))).toEqual([12, 12, 24, 24, 24]);
    expect(wofMonths(2014, '2028-02-01')).toBe(12);
  });
  it('knows real dates', () => {
    expect(isDay('2028-02-29')).toBe(true);
    for (const bad of ['', '2027-02-29', '20270-01-01', '0202-01-01', null]) expect(isDay(bad)).toBe(false);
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

describe('renewing', () => {
  const wof = (due: string | null, everyMonths = 12, year = 2012) => {
    const v = { ...car(), year };
    const r = { ...v.reminders[0]!, dueDate: due, everyMonths };
    return (date: string) => nextDate(v, r, date);
  };
  it('keeps the old WOF date only when passing within 14 days of it', () => {
    expect(wof('2026-12-20')('2026-12-06')).toBe('2027-12-20');
    expect(wof('2026-12-20')('2026-12-05')).toBe('2027-12-05');
    expect(wof('2025-06-01')('2026-12-05')).toBe('2027-12-05'); // long expired: not a date that's already gone
  });
  it('moves old reminders to the new rules but respects an interval set by hand', () => {
    expect(wof('2026-12-20', 6, 1998)('2026-12-20')).toBe('2027-12-20');
    expect(wof('2026-12-20', 12, 2021)('2026-12-20')).toBe('2028-12-20');
    expect(wof('2026-12-20', 6, 2012)('2026-12-20')).toBe('2027-06-20');
  });
  it('uses the date from the label when given', () => {
    const v = car();
    expect(complete(v, v.reminders[0]!.id, { date: '2026-12-10', odo: 1, cost: 0, what: 'WOF' }, '2027-11-11').reminders[0]!.dueDate).toBe('2027-11-11');
  });
  it('road user charges follow on from the last block, not from the odometer', () => {
    const v = newVehicle({ name: 'Ute', plate: '', year: 2015, fuel: 'diesel', odo: 50_000, today: '2026-12-01' });
    const ruc = v.reminders.find((r) => r.kind === 'ruc')!;
    expect(complete(v, ruc.id, { date: '2026-12-10', odo: 50_600, cost: 8000, what: 'RUC' }).reminders.find((r) => r.kind === 'ruc')!.dueKm).toBe(52_000);
  });
});

describe('insights', () => {
  it('brings together what needs doing on every vehicle, overdue first', () => {
    const a = { ...car(), name: 'A' };
    const b = { ...newVehicle({ name: 'B', plate: '', year: 2012, fuel: 'petrol', odo: 1, today: '2026-06-01', wofDate: '2026-12-01' }) };
    expect(needsAttention([a, b], '2026-12-04').map((x) => [x.v.name, x.d.reminder.kind, x.d.status])).toEqual([
      ['B', 'wof', 'overdue'],
      ['A', 'wof', 'soon'],
    ]);
  });
  it('spots a tank that is thirstier than usual', () => {
    const tanks = (last: number) => economy([0, 1, 2, 3, 4].map((i) => fill(`2026-0${i + 1}-01`, 1000 + i * 500, i === 4 ? last : 35, 1)));
    expect(thirstier(tanks(42))).toBeCloseTo(0.2);
    expect(thirstier(tanks(36))).toBeNull();
    expect(thirstier(economy([]))).toBeNull();
  });
  it('exports history safely and reads amounts strictly', () => {
    const v = { ...car(), fills: [fill('2026-11-02', 1000, 40, 9000)], jobs: [{ id: 'j', date: '2026-12-03', odo: null, cost: 6500, what: '=HYPERLINK("x")' }] };
    expect(historyCsv(v).split('\r\n').slice(1, 3)).toEqual([`2026-12-03,Work,"'=HYPERLINK(""x"")",,65.00`, '2026-11-02,Fuel,"40 L",1000,90.00']);
    expect(['$1,250', '45.2', '.5', '12.3.4', 'abc', ''].map(parseCents)).toEqual([125000, 4520, 50, null, null, null]);
  });
});

describe('calendar export', () => {
  it('includes distance reminders on their likely day, with ids that stay the same', () => {
    const v = { ...car(), name: 'Mum; Dad', fills: [fill('2026-06-01', 100_000, 40, 1), fill('2026-11-28', 109_000, 40, 1)] };
    const text = toIcs([v], '2026-12-04');
    expect(text).toContain('SUMMARY:Service due about now: Mum\\; Dad ABC123');
    expect(text).toContain('DTSTART;VALUE=DATE:20261224');
    expect(text).toContain(`UID:${v.reminders[0]!.id}@garage`);
    expect(text.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });
});

describe('damaged data', () => {
  it('drops a fill-up with no date, which used to stop the app opening', () => {
    const v = car();
    const d = validate({ vehicles: [{ ...v, fills: [fill('', 1000, 40, 1), fill('2026-07-01', 101_000, 40, 1)] }] });
    expect(d.vehicles[0]!.fills).toHaveLength(1);
    expect(dueList(d.vehicles[0]!, '2026-12-04')).toHaveLength(3);
  });
  it('copes with a reminder so far off that the date would overflow', () => {
    const v = { ...car(), fills: [fill('2026-06-01', 100_000, 1, 1), fill('2026-12-01', 100_001, 1, 1)] };
    v.reminders[2]!.dueKm = 9_999_999;
    expect(dueList(v, '2026-12-04')).toHaveLength(3);
  });
  it('refuses the wrong file', () => {
    expect(() => validate({})).toThrow("isn't a Garage backup");
    expect(() => validate({ vehicles: [{ id: '1', name: 'x' }] })).toThrow('damaged');
  });
});
