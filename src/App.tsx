import { useEffect, useRef, useState } from 'react';
import { addMonths, complete, currentOdo, dueList, economy, historyCsv, isDay, KIND_LABEL, kmPerDay, monthlyCosts, needsAttention, newVehicle, nextDate, parseCents, thirstier, type Due, type Reminder, type ReminderKind, type Vehicle } from './lib/garage';
import { download, km, money, nice, toIcs, today, useData, validate } from './lib/store';

type SetData = ReturnType<typeof useData>[1];
const btn = 'h-11 rounded-lg px-4 font-medium';
const primary = `${btn} bg-accent text-paper font-semibold`;
const ghost = `${btn} border border-line hover:border-accent`;
const field = 'mt-1 h-11 w-full rounded-lg border border-line bg-paper px-3';

export function App() {
  const [data, setData] = useData();
  const [current, setCurrent] = useState<string | null>(data.vehicles[0]?.id ?? null);
  const [adding, setAdding] = useState(false);
  const v = data.vehicles.find((x) => x.id === current) ?? data.vehicles[0];
  const update = (fn: (v: Vehicle) => Vehicle) => v && setData((d) => ({ ...d, vehicles: d.vehicles.map((x) => (x.id === v.id ? fn(x) : x)) }));
  const add = (nv: Vehicle) => {
    setData((d) => ({ ...d, vehicles: [...d.vehicles, nv] }));
    setCurrent(nv.id);
    setAdding(false);
  };
  return (
    <div className="mx-auto max-w-6xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-16 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3 py-4">
        <h1 className="text-3xl font-bold tracking-tight">Garage</h1>
        <div className="flex flex-wrap gap-2">
          {data.vehicles.map((x) => (
            <button key={x.id} onClick={() => setCurrent(x.id)} className={`h-11 rounded-full border px-4 text-sm font-medium ${x.id === v?.id ? 'border-accent bg-accent-soft text-accent' : 'border-line'}`}>
              {x.name}
            </button>
          ))}
          {data.vehicles.length > 0 && (
            <button onClick={() => setAdding(true)} className="h-11 rounded-full border border-dashed border-line px-4 text-sm">
              + Vehicle
            </button>
          )}
        </div>
      </header>
      {data.vehicles.length > 1 && !adding && <Attention vehicles={data.vehicles} onPick={setCurrent} />}
      {!v || adding ? (
        <AddVehicle onAdd={add} onCancel={data.vehicles.length ? () => setAdding(false) : undefined} />
      ) : (
        <VehiclePage key={v.id} v={v} update={update} data={data} setData={setData} onDelete={() => setCurrent(null)} />
      )}
    </div>
  );
}

/** With several vehicles: what needs doing on any of them, so nothing hides behind a tab. */
function Attention({ vehicles, onPick }: { vehicles: Vehicle[]; onPick: (id: string) => void }) {
  const list = needsAttention(vehicles, today());
  if (!list.length) return <p className="mb-4 text-sm text-muted">Nothing due in the next month on any vehicle.</p>;
  return (
    <ul aria-label="Needs doing" className="mb-6 flex flex-wrap gap-2">
      {list.map(({ v, d }) => (
        <li key={d.reminder.id}>
          <button onClick={() => onPick(v.id)} className={`min-h-11 rounded-lg border px-3 py-1 text-left text-sm ${d.status === 'overdue' ? 'border-late bg-late-soft text-late' : 'border-line bg-card'}`}>
            <b className="font-semibold">{v.name}</b>: {d.reminder.label}, {dueText(d)}
          </button>
        </li>
      ))}
    </ul>
  );
}

function AddVehicle({ onAdd, onCancel }: { onAdd: (v: Vehicle) => void; onCancel?: () => void }) {
  const [f, setF] = useState({ name: '', plate: '', year: '', fuel: 'petrol' as Vehicle['fuel'], odo: '', wof: '', rego: '' });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const t = today();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!f.name.trim()) return;
        if ((f.wof && !isDay(f.wof)) || (f.rego && !isDay(f.rego))) return;
        onAdd(newVehicle({ name: f.name.trim(), plate: f.plate.trim(), year: f.year ? Number(f.year) : null, fuel: f.fuel, odo: Number(f.odo) || 0, today: t, wofDate: f.wof || null, regoDate: f.rego || null }));
      }}
      className="max-w-2xl space-y-4 rounded-2xl border border-line bg-card p-6"
    >
      <div>
        <h2 className="text-xl font-semibold">Add a vehicle</h2>
        <p className="text-muted">WOF, rego, servicing and road user charges in one place, with reminders before they're due.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">
          Name
          <input autoFocus required value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Mum's Corolla" className={field} />
        </label>
        <label className="text-sm font-medium">
          Plate
          <input value={f.plate} onChange={(e) => set({ plate: e.target.value.toUpperCase() })} maxLength={8} className={`${field} uppercase`} />
        </label>
        <label className="text-sm font-medium">
          Year first registered
          <input value={f.year} onChange={(e) => set({ year: e.target.value.replace(/\D/g, '').slice(0, 4) })} inputMode="numeric" placeholder="2012" title="Anywhere in the world, for an import" className={field} />
        </label>
        <label className="text-sm font-medium">
          Fuel
          <select value={f.fuel} onChange={(e) => set({ fuel: e.target.value as Vehicle['fuel'] })} className={field}>
            <option value="petrol">Petrol</option>
            <option value="diesel">Diesel</option>
            <option value="hybrid">Hybrid</option>
            <option value="ev">Electric</option>
          </select>
        </label>
        <label className="text-sm font-medium">
          Odometer now (km)
          <input value={f.odo} onChange={(e) => set({ odo: e.target.value.replace(/\D/g, '') })} inputMode="numeric" className={field} />
        </label>
        <span />
        <label className="text-sm font-medium">
          WOF expires
          <input type="date" value={f.wof} onChange={(e) => set({ wof: e.target.value })} className={field} />
        </label>
        <label className="text-sm font-medium">
          Rego expires
          <input type="date" value={f.rego} onChange={(e) => set({ rego: e.target.value })} className={field} />
        </label>
      </div>
      <p className="text-sm text-muted">Both dates are on the labels on the windscreen. Diesel and electric vehicles also get a road user charges reminder.</p>
      <div className="flex gap-2">
        <button className={primary}>Add vehicle</button>
        {onCancel ? (
          <button type="button" onClick={onCancel} className={ghost}>
            Cancel
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              const v = newVehicle({ name: 'Example Corolla', plate: 'ABC123', year: 2012, fuel: 'petrol', odo: 142_300, today: addMonths(today(), -7), wofDate: addMonths(today(), 0).slice(0, 8) + '20', regoDate: addMonths(today(), 3) });
              const t0 = v.odoDate;
              // a fill every fortnight, about 620 km at 6.5-7.5 L/100km and $2.89 a litre
              v.fills = Array.from({ length: 14 }, (_, i) => {
                const litres = Math.round((620 * (6.5 + (i % 4) * 0.3)) / 10) / 10;
                return { id: crypto.randomUUID(), date: new Date(Date.parse(`${t0}T00:00:00Z`) + i * 15 * 86_400_000).toISOString().slice(0, 10), odo: 142_300 + i * 620, amount: litres, cost: Math.round(litres * 289), full: true };
              });
              v.jobs = [{ id: crypto.randomUUID(), date: addMonths(t0, 2), odo: 145_100, cost: 18900, what: 'New front tyres' }];
              onAdd(v);
            }}
            className={ghost}
          >
            Try an example
          </button>
        )}
      </div>
    </form>
  );
}

function dueText(d: Due) {
  const parts: string[] = [];
  if (d.daysLeft !== null) parts.push(d.daysLeft < 0 ? `${-d.daysLeft} days overdue` : d.daysLeft === 0 ? 'due today' : `in ${d.daysLeft} days`);
  if (d.kmLeft !== null) parts.push(d.kmLeft < 0 ? `${km(-d.kmLeft)} over` : `in ${km(d.kmLeft)}`);
  return parts.join(' or ') || 'no date set';
}

function VehiclePage({ v, update, data, setData, onDelete }: { v: Vehicle; update: (fn: (v: Vehicle) => Vehicle) => void; data: ReturnType<typeof useData>[0]; setData: SetData; onDelete: () => void }) {
  const t = today();
  const due = dueList(v, t);
  const odo = currentOdo(v);
  const rate = kmPerDay(v);
  const eco = economy(v.fills);
  const worse = thirstier(eco);
  const tanks = eco.stretches.slice(-12);
  const maxTank = Math.max(...tanks.map((x) => x.per100));
  const [all, setAll] = useState(false);
  const [details, setDetails] = useState(false);
  const months = monthlyCosts(v, t);
  const maxMonth = Math.max(1, ...months.map((m) => m.fuel + m.work));
  const year = months.reduce((s, m) => s + m.fuel + m.work, 0);
  const [doing, setDoing] = useState<Reminder | null>(null);
  const [editing, setEditing] = useState<Reminder | 'new' | null>(null);
  const unit = v.fuel === 'ev' ? 'kWh' : 'L';
  const history = [...v.fills.map((f) => ({ kind: 'fill' as const, date: f.date, id: f.id, f })), ...v.jobs.map((j) => ({ kind: 'job' as const, date: j.date, id: j.id, j }))].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold">
            {v.name} {v.plate && <span className="ml-1 rounded border border-ink px-2 py-0.5 align-middle font-mono text-base">{v.plate}</span>}
          </h2>
          <p className="text-muted">
            {km(odo)}
            {rate && ` · about ${km(rate * 365)} a year`}
            {v.year && ` · ${v.year}`}
          </p>
          {v.notes && <p className="mt-1 text-sm whitespace-pre-line text-muted">{v.notes}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
        <button onClick={() => setDetails(true)} className={ghost}>
          Edit details and odometer
        </button>
        <button onClick={() => download('car-reminders.ics', toIcs(data.vehicles), 'text/calendar')} className={ghost}>
          Add reminders to calendar
        </button>
        </div>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-semibold tracking-wide text-muted uppercase">Coming up</h3>
          <button onClick={() => setEditing('new')} className="h-11 px-2 text-sm font-medium text-accent">
            + Reminder
          </button>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {due.map((d) => (
            <li key={d.reminder.id} className={`flex flex-col rounded-xl border p-4 ${d.status === 'overdue' ? 'border-late bg-late-soft' : d.status === 'soon' ? 'border-accent bg-card' : 'border-line bg-card'}`}>
              <button onClick={() => setEditing(d.reminder)} className="text-left">
                <span className="font-semibold">{d.reminder.label}</span>
                <span className={`block text-sm ${d.status === 'overdue' ? 'font-medium text-late' : d.status === 'soon' ? 'font-medium text-accent' : 'text-muted'}`}>{dueText(d)}</span>
                {d.when && <span className="block text-sm text-muted">{d.reminder.dueDate === d.when ? nice(d.when) : `around ${nice(d.when)}`}</span>}
              </button>
              <button onClick={() => setDoing(d.reminder)} className="mt-3 h-11 self-start rounded-lg border border-line px-3 text-sm hover:border-accent">
                Done
              </button>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
        <FillForm v={v} unit={unit} odo={odo} onAdd={(f) => update((x) => ({ ...x, fills: [...x.fills, f] }))} />
        <section className="rounded-xl border border-line bg-card p-5">
          <h3 className="font-semibold">Running costs</h3>
          <dl className="mt-3 grid grid-cols-3 gap-3">
            <div>
              <dt className="text-xs text-muted">Last 12 months</dt>
              <dd className="text-xl font-semibold">{money(year)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Economy</dt>
              <dd className="text-xl font-semibold">{eco.per100 ? `${eco.per100.toFixed(1)} ${unit}/100km` : '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Fuel per km</dt>
              <dd className="text-xl font-semibold">{eco.costPerKm ? `${eco.costPerKm.toFixed(1)}c` : '—'}</dd>
            </div>
          </dl>
          <div className="mt-4 flex h-28 items-end gap-1" aria-label="Spending per month">
            {months.map((m) => (
              <div key={m.month} className="flex flex-1 flex-col items-center gap-1" title={`${m.month}: fuel ${money(m.fuel)}, work ${money(m.work)}`}>
                <div className="flex w-full flex-col justify-end" style={{ height: 88 }}>
                  <div className="w-full rounded-t bg-accent/40" style={{ height: `${(m.work / maxMonth) * 88}px` }} />
                  <div className={`w-full bg-accent ${m.work ? '' : 'rounded-t'}`} style={{ height: `${(m.fuel / maxMonth) * 88}px` }} />
                </div>
                <span className="text-[10px] text-muted">{new Date(`${m.month}-01T00:00:00`).toLocaleDateString(undefined, { month: 'narrow' })}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">
            <span className="mr-1 inline-block size-2 rounded-sm bg-accent" /> {v.fuel === 'ev' ? 'Charging' : 'Fuel'} <span className="mr-1 ml-3 inline-block size-2 rounded-sm bg-accent/40" /> Work and fees
          </p>
          {tanks.length > 1 && (
            <>
              <h4 className="mt-5 text-sm font-medium">{unit}/100km, last {tanks.length} full {v.fuel === 'ev' ? 'charges' : 'tanks'}</h4>
              <div className="mt-2 flex h-16 items-end gap-1">
                {tanks.map((x, i) => (
                  <div key={i} className="flex-1 rounded-t bg-accent/70" style={{ height: `${(x.per100 / maxTank) * 100}%` }} title={`${nice(x.date)}: ${x.per100.toFixed(1)} ${unit}/100km`} />
                ))}
              </div>
            </>
          )}
          {worse !== null && (
            <p role="status" className="mt-3 rounded-lg bg-late-soft p-3 text-sm text-late">
              The last {v.fuel === 'ev' ? 'charge' : 'tank'} was {Math.round(worse * 100)}% thirstier than usual. Tyre pressures are the first thing to check.
            </p>
          )}
        </section>
      </div>

      <section>
        <h3 className="mb-2 text-sm font-semibold tracking-wide text-muted uppercase">History</h3>
        {history.length === 0 ? (
          <p className="text-muted">Fill-ups and work done show up here.</p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
            {history.slice(0, all ? undefined : 50).map((h) => (
              <li key={h.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <span className="w-24 shrink-0 text-muted">{nice(h.date)}</span>
                <span className="min-w-0 flex-1">
                  {h.kind === 'fill' ? (
                    <>
                      {h.f.amount} {unit}
                      {!h.f.full && ' (part fill)'}{' '}
                      <span className="text-muted">
                        · {km(h.f.odo)}
                        {h.f.amount > 0 && h.f.cost > 0 && ` · ${money(Math.round(h.f.cost / h.f.amount))}/${unit}`}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="font-medium">{h.j.what}</span>
                      {h.j.odo !== null && <span className="text-muted"> · {km(h.j.odo)}</span>}
                    </>
                  )}
                </span>
                <span className="font-medium">{money(h.kind === 'fill' ? h.f.cost : h.j.cost)}</span>
                <button
                  onClick={() => confirm(`Delete this entry from ${nice(h.date)}?`) && update((x) => (h.kind === 'fill' ? { ...x, fills: x.fills.filter((f) => f.id !== h.id) } : { ...x, jobs: x.jobs.filter((j) => j.id !== h.id) }))}
                  className="size-11 text-muted hover:text-late"
                  aria-label={`Delete ${h.kind === 'fill' ? 'fill-up' : h.j.what}, ${nice(h.date)}`}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
        {history.length > 50 && !all && (
          <button onClick={() => setAll(true)} className={`${ghost} mt-3`}>
            Show all {history.length}
          </button>
        )}
      </section>

      <section className="flex flex-wrap gap-2 border-t border-line pt-4">
        <button onClick={() => setDoing({ id: '', kind: 'other', label: 'Other work', dueDate: null, dueKm: null, everyKm: null, everyMonths: null })} className={ghost}>
          Log other work
        </button>
        {history.length > 0 && (
          <button onClick={() => download(`${v.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'vehicle'}-history.csv`, historyCsv(v), 'text/csv')} className={ghost}>
            Download history (CSV)
          </button>
        )}
        <button onClick={() => download(`garage-backup-${today()}.json`, JSON.stringify(data), 'application/json')} className={ghost}>
          Back up
        </button>
        <label className={`${ghost} flex cursor-pointer items-center`}>
          Restore…
          <input
            type="file"
            accept=".json"
            className="sr-only"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              try {
                const d = validate(JSON.parse(await file.text()));
                if (confirm(`Replace everything with ${d.vehicles.length} vehicles from this backup?`)) setData(d);
              } catch (err) {
                alert(err instanceof SyntaxError ? "That file isn't a Garage backup." : (err as Error).message);
              }
            }}
          />
        </label>
        <button
          onClick={() => {
            if (!confirm(`Delete ${v.name} and all its history?`)) return;
            setData((d) => ({ ...d, vehicles: d.vehicles.filter((x) => x.id !== v.id) }));
            onDelete();
          }}
          className={`${btn} ml-auto text-late hover:bg-late-soft`}
        >
          Delete vehicle
        </button>
      </section>

      <Dialog open={!!doing} onClose={() => setDoing(null)} title={doing?.id ? `${doing.label} done` : 'Log work'}>
        {doing && (
          <DoneForm
            v={v}
            r={doing}
            odo={odo}
            onSave={(job, due) => {
              update((x) => (doing.id ? complete(x, doing.id, job, due) : { ...x, jobs: [{ ...job, id: crypto.randomUUID() }, ...x.jobs] }));
              setDoing(null);
            }}
          />
        )}
      </Dialog>
      <Dialog open={details} onClose={() => setDetails(false)} title="Details">
        <DetailsForm
          v={v}
          odo={odo}
          onSave={(p) => {
            update((x) => ({ ...x, ...p }));
            setDetails(false);
          }}
        />
      </Dialog>
      <Dialog open={!!editing} onClose={() => setEditing(null)} title={editing === 'new' ? 'New reminder' : 'Edit reminder'}>
        {editing && (
          <ReminderForm
            r={editing === 'new' ? null : editing}
            onSave={(r) => {
              update((x) => ({ ...x, reminders: x.reminders.some((y) => y.id === r.id) ? x.reminders.map((y) => (y.id === r.id ? r : y)) : [...x.reminders, r] }));
              setEditing(null);
            }}
            onDelete={(id) => {
              update((x) => ({ ...x, reminders: x.reminders.filter((y) => y.id !== id) }));
              setEditing(null);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

function FillForm({ v, unit, odo, onAdd }: { v: Vehicle; unit: string; odo: number; onAdd: (f: Vehicle['fills'][number]) => void }) {
  const [f, setF] = useState({ date: today(), odo: '', amount: '', cost: '', full: true });
  const [err, setErr] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const o = Number(f.odo);
        const a = Number(f.amount);
        const cost = parseCents(f.cost);
        if (!o || !(a > 0) || cost === null) return setErr('Fill in the odometer, amount and cost, as numbers.');
        if (!isDay(f.date)) return setErr('Pick the date.');
        if (o < odo - 50_000) return setErr(`That's well under the last reading (${km(odo)}). Check the odometer.`);
        if (odo > 0 && o > odo + 5000 && !confirm(`That's ${km(o - odo)} more than the last reading (${km(odo)}). Is it right?`)) return;
        onAdd({ id: crypto.randomUUID(), date: f.date, odo: o, amount: a, cost, full: f.full });
        setF({ date: today(), odo: '', amount: '', cost: '', full: true });
        setErr('');
      }}
      className="rounded-xl border border-line bg-card p-5"
    >
      <h3 className="font-semibold">{v.fuel === 'ev' ? 'Add a charge' : 'Add a fill-up'}</h3>
      <div className="mt-2 grid grid-cols-2 gap-3">
        <label className="text-sm font-medium">
          Date
          <input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className={field} />
        </label>
        <label className="text-sm font-medium">
          Odometer
          <input value={f.odo} onChange={(e) => setF({ ...f, odo: e.target.value.replace(/\D/g, '') })} inputMode="numeric" placeholder={String(odo)} className={field} />
        </label>
        <label className="text-sm font-medium">
          {unit === 'L' ? 'Litres' : 'kWh'}
          <input value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} inputMode="decimal" className={field} />
        </label>
        <label className="text-sm font-medium">
          Cost
          <input value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} inputMode="decimal" placeholder="$" className={field} />
        </label>
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.full} onChange={(e) => setF({ ...f, full: e.target.checked })} className="size-5 accent-[var(--color-accent)]" />
        Filled right up (needed to work out economy)
      </label>
      {err && <p role="alert" className="mt-2 text-sm text-late">{err}</p>}
      <button className={`${primary} mt-3`}>Add</button>
    </form>
  );
}

function DoneForm({ v, r, odo, onSave }: { v: Vehicle; r: Reminder; odo: number; onSave: (j: { date: string; odo: number | null; cost: number; what: string }, due?: string | null) => void }) {
  const [err, setErr] = useState('');
  // What's worked out, until a date is typed in from the new label.
  const [typed, setTyped] = useState<string | null>(null);
  const [f, setF] = useState({ date: today(), odo: String(odo), cost: '', what: r.id ? r.label : '' });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const cost = parseCents(f.cost || '0');
        if (!f.what.trim()) return setErr('Say what was done.');
        if (!isDay(f.date)) return setErr('Pick the date it was done.');
        if (cost === null) return setErr('The cost should be a number, like 189.50.');
        if (typed && !isDay(typed)) return setErr('Check the next due date.');
        onSave({ date: f.date, odo: f.odo ? Number(f.odo) : null, cost, what: f.what.trim() }, typed === null ? undefined : typed || null);
      }}
      className="space-y-3"
    >
      <label className="block text-sm font-medium">
        What was done
        <input value={f.what} onChange={(e) => setF({ ...f, what: e.target.value })} className={field} placeholder="New wiper blades" />
      </label>
      <div className="grid grid-cols-3 gap-3">
        <label className="text-sm font-medium">
          Date
          <input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className={field} />
        </label>
        <label className="text-sm font-medium">
          Odometer
          <input value={f.odo} onChange={(e) => setF({ ...f, odo: e.target.value.replace(/\D/g, '') })} inputMode="numeric" className={field} />
        </label>
        <label className="text-sm font-medium">
          Cost
          <input value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} inputMode="decimal" placeholder="$" className={field} />
        </label>
      </div>
      {r.id && r.everyMonths && (
        <label className="block text-sm font-medium">
          Next due
          <input type="date" value={typed ?? (isDay(f.date) ? (nextDate(v, r, f.date) ?? '') : '')} onChange={(e) => setTyped(e.target.value)} className={field} />
          <span className="mt-1 block font-normal text-muted">{r.kind === 'wof' || r.kind === 'rego' ? 'Worked out for you. If the new label says something else, go with the label.' : 'Worked out for you. Change it if you were told something else.'}</span>
        </label>
      )}
      {r.id && r.everyKm && <p className="text-sm text-muted">And again {km(r.everyKm)} later.</p>}
      {err && (
        <p role="alert" className="text-sm text-late">
          {err}
        </p>
      )}
      <button className={primary}>Save</button>
    </form>
  );
}

function DetailsForm({ v, odo, onSave }: { v: Vehicle; odo: number; onSave: (p: Partial<Vehicle>) => void }) {
  const [f, setF] = useState({ name: v.name, plate: v.plate, year: v.year?.toString() ?? '', fuel: v.fuel, odo: String(odo), notes: v.notes ?? '' });
  const [err, setErr] = useState('');
  // The reading is the highest one known, so a lower figure only sticks if it isn't contradicted by the history.
  const highest = Math.max(0, ...v.fills.map((x) => x.odo), ...v.jobs.map((x) => x.odo ?? 0));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const n = Number(f.odo);
        if (!f.name.trim()) return setErr('Give it a name.');
        if (n !== odo && n < highest) return setErr(`Your history has a reading of ${km(highest)}. If that one's wrong, delete it from the history first.`);
        onSave({ name: f.name.trim(), plate: f.plate.trim(), year: f.year ? Number(f.year) : null, fuel: f.fuel, notes: f.notes.trim() || undefined, ...(n !== odo ? { odo: n, odoDate: today() } : {}) });
      }}
      className="space-y-3"
    >
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-medium">
          Name
          <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={field} />
        </label>
        <label className="text-sm font-medium">
          Plate
          <input value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value.toUpperCase() })} maxLength={8} className={field} />
        </label>
        <label className="text-sm font-medium">
          Odometer now (km)
          <input value={f.odo} onChange={(e) => setF({ ...f, odo: e.target.value.replace(/\D/g, '') })} inputMode="numeric" className={field} />
        </label>
        <label className="text-sm font-medium">
          Year first registered
          <input value={f.year} onChange={(e) => setF({ ...f, year: e.target.value.replace(/\D/g, '').slice(0, 4) })} inputMode="numeric" className={field} />
        </label>
        <label className="text-sm font-medium">
          Fuel
          <select value={f.fuel} onChange={(e) => setF({ ...f, fuel: e.target.value as Vehicle['fuel'] })} className={field}>
            <option value="petrol">Petrol</option>
            <option value="diesel">Diesel</option>
            <option value="hybrid">Hybrid</option>
            <option value="ev">Electric</option>
          </select>
        </label>
      </div>
      <label className="block text-sm font-medium">
        Notes
        <textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} rows={3} maxLength={1000} placeholder="Tyre size and pressures, policy number…" className="mt-1 w-full rounded-lg border border-line bg-paper p-3" />
      </label>
      {err && (
        <p role="alert" className="text-sm text-late">
          {err}
        </p>
      )}
      <button className={primary}>Save</button>
    </form>
  );
}

function ReminderForm({ r, onSave, onDelete }: { r: Reminder | null; onSave: (r: Reminder) => void; onDelete: (id: string) => void }) {
  const [f, setF] = useState({ kind: r?.kind ?? ('other' as ReminderKind), label: r?.label ?? '', dueDate: r?.dueDate ?? '', dueKm: r?.dueKm?.toString() ?? '', everyMonths: r?.everyMonths?.toString() ?? '', everyKm: r?.everyKm?.toString() ?? '' });
  const n = (s: string) => (s.trim() ? Number(s) : null);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ id: r?.id ?? crypto.randomUUID(), kind: f.kind, label: f.label.trim() || KIND_LABEL[f.kind], dueDate: f.dueDate || null, dueKm: n(f.dueKm), everyMonths: n(f.everyMonths), everyKm: n(f.everyKm) });
      }}
      className="space-y-3"
    >
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-medium">
          Type
          <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as ReminderKind, label: f.label || KIND_LABEL[e.target.value as ReminderKind] })} className={field}>
            {Object.entries(KIND_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          Name
          <input value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder={KIND_LABEL[f.kind]} className={field} />
        </label>
        <label className="text-sm font-medium">
          Due date
          <input type="date" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} className={field} />
        </label>
        <label className="text-sm font-medium">
          Or at (km)
          <input value={f.dueKm} onChange={(e) => setF({ ...f, dueKm: e.target.value.replace(/\D/g, '') })} inputMode="numeric" className={field} />
        </label>
        <label className="text-sm font-medium">
          Repeats every (months)
          <input value={f.everyMonths} onChange={(e) => setF({ ...f, everyMonths: e.target.value.replace(/\D/g, '') })} inputMode="numeric" className={field} />
        </label>
        <label className="text-sm font-medium">
          Or every (km)
          <input value={f.everyKm} onChange={(e) => setF({ ...f, everyKm: e.target.value.replace(/\D/g, '') })} inputMode="numeric" className={field} />
        </label>
      </div>
      {f.kind === 'ruc' && <p className="text-sm text-muted">Set "Or at (km)" to the end distance on your RUC licence label.</p>}
      <div className="flex gap-2">
        <button className={primary}>Save</button>
        {r && (
          <button type="button" onClick={() => confirm(`Delete the ${r.label} reminder?`) && onDelete(r.id)} className={`${btn} ml-auto text-late hover:bg-late-soft`}>
            Delete
          </button>
        )}
      </div>
    </form>
  );
}

function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (open && d && !d.open) d.showModal();
    if (!open && d?.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-2xl border border-line bg-card p-0 text-ink">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button onClick={onClose} className="px-2 text-muted hover:text-ink" aria-label="Close">
          ✕
        </button>
      </div>
      <div className="p-5">{open && children}</div>
    </dialog>
  );
}
