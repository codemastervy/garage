import { useEffect, useRef, useState } from 'react';
import { addMonths, complete, currentOdo, dueList, economy, KIND_LABEL, kmPerDay, monthlyCosts, newVehicle, type Due, type Reminder, type ReminderKind, type Vehicle } from './lib/garage';
import { download, km, money, nice, toIcs, today, useData, validate } from './lib/store';

type SetData = ReturnType<typeof useData>[1];
const btn = 'h-11 rounded-lg px-4 font-medium';
const primary = `${btn} bg-accent text-paper font-semibold`;
const ghost = `${btn} border border-line hover:border-accent`;
const field = 'mt-1 h-11 w-full rounded-lg border border-line bg-paper px-3';
const cents = (s: string) => Math.round(Number(s.replace(/[^0-9.]/g, '')) * 100) || 0;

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
            <button key={x.id} onClick={() => setCurrent(x.id)} className={`h-10 rounded-full border px-4 text-sm font-medium ${x.id === v?.id ? 'border-accent bg-accent-soft text-accent' : 'border-line'}`}>
              {x.name}
            </button>
          ))}
          {data.vehicles.length > 0 && (
            <button onClick={() => setAdding(true)} className="h-10 rounded-full border border-dashed border-line px-4 text-sm">
              + Vehicle
            </button>
          )}
        </div>
      </header>
      {!v || adding ? (
        <AddVehicle onAdd={add} onCancel={data.vehicles.length ? () => setAdding(false) : undefined} />
      ) : (
        <VehiclePage key={v.id} v={v} update={update} data={data} setData={setData} onDelete={() => setCurrent(null)} />
      )}
    </div>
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
          <input value={f.year} onChange={(e) => set({ year: e.target.value.replace(/\D/g, '').slice(0, 4) })} inputMode="numeric" placeholder="2012" className={field} />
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
        </div>
        <button onClick={() => download('car-reminders.ics', toIcs(data.vehicles), 'text/calendar')} className={ghost}>
          Add reminders to calendar
        </button>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-semibold tracking-wide text-muted uppercase">Coming up</h3>
          <button onClick={() => setEditing('new')} className="text-sm text-accent">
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
              <button onClick={() => setDoing(d.reminder)} className="mt-3 h-9 self-start rounded-lg border border-line px-3 text-sm hover:border-accent">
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
        </section>
      </div>

      <section>
        <h3 className="mb-2 text-sm font-semibold tracking-wide text-muted uppercase">History</h3>
        {history.length === 0 ? (
          <p className="text-muted">Fill-ups and work done show up here.</p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
            {history.slice(0, 50).map((h) => (
              <li key={h.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <span className="w-24 shrink-0 text-muted">{nice(h.date)}</span>
                <span className="min-w-0 flex-1">
                  {h.kind === 'fill' ? (
                    <>
                      {h.f.amount} {unit}
                      {!h.f.full && ' (part fill)'} <span className="text-muted">· {km(h.f.odo)}</span>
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
                  onClick={() => update((x) => (h.kind === 'fill' ? { ...x, fills: x.fills.filter((f) => f.id !== h.id) } : { ...x, jobs: x.jobs.filter((j) => j.id !== h.id) }))}
                  className="text-muted hover:text-late"
                  aria-label="Delete"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-wrap gap-2 border-t border-line pt-4">
        <button onClick={() => setDoing({ id: '', kind: 'other', label: 'Other work', dueDate: null, dueKm: null, everyKm: null, everyMonths: null })} className={ghost}>
          Log other work
        </button>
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
            r={doing}
            odo={odo}
            onSave={(job) => {
              update((x) => (doing.id ? complete(x, doing.id, job) : { ...x, jobs: [{ ...job, id: crypto.randomUUID() }, ...x.jobs] }));
              setDoing(null);
            }}
          />
        )}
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
        if (!o || !a || !f.cost) return setErr('Fill in the odometer, amount and cost.');
        if (o < odo - 50_000) return setErr(`That's well under the last reading (${km(odo)}). Check the odometer.`);
        onAdd({ id: crypto.randomUUID(), date: f.date, odo: o, amount: a, cost: cents(f.cost), full: f.full });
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
      {err && <p className="mt-2 text-sm text-late">{err}</p>}
      <button className={`${primary} mt-3`}>Add</button>
    </form>
  );
}

function DoneForm({ r, odo, onSave }: { r: Reminder; odo: number; onSave: (j: { date: string; odo: number | null; cost: number; what: string }) => void }) {
  const [f, setF] = useState({ date: today(), odo: String(odo), cost: '', what: r.id ? r.label : '' });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!f.what.trim()) return;
        onSave({ date: f.date, odo: f.odo ? Number(f.odo) : null, cost: cents(f.cost || '0'), what: f.what.trim() });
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
      {r.id && (r.everyMonths || r.everyKm) && (
        <p className="text-sm text-muted">
          The next one will be due {[r.everyMonths && `${r.everyMonths} months`, r.everyKm && km(r.everyKm)].filter(Boolean).join(' or ')} later.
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
          <button type="button" onClick={() => onDelete(r.id)} className={`${btn} ml-auto text-late hover:bg-late-soft`}>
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
