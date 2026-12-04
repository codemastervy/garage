import { useEffect, useState } from 'react';
import type { Vehicle } from './garage';

export interface Data {
  version: 1;
  vehicles: Vehicle[];
}
const KEY = 'garage.v1';

export function validate(x: unknown): Data {
  const d = x as Partial<Data>;
  if (!d || typeof d !== 'object' || !Array.isArray(d.vehicles)) throw new Error("That file isn't a Garage backup.");
  for (const v of d.vehicles) {
    if (typeof v?.id !== 'string' || typeof v.name !== 'string' || !Array.isArray(v.reminders) || !Array.isArray(v.fills) || !Array.isArray(v.jobs)) throw new Error('A vehicle in that file is damaged.');
  }
  return { version: 1, vehicles: d.vehicles };
}

function load(): Data {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return validate(JSON.parse(raw));
  } catch {
    /* empty */
  }
  return { version: 1, vehicles: [] };
}

export function useData() {
  const [data, setData] = useState<Data>(load);
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(data));
  }, [data]);
  useEffect(() => {
    const on = (e: StorageEvent) => {
      if (e.key !== KEY || !e.newValue) return;
      try {
        setData(validate(JSON.parse(e.newValue)));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);
  return [data, setData] as const;
}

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

/** Calendar file with an all-day event for each dated reminder, with an alert a week before. */
export function toIcs(vehicles: Vehicle[]): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Garage//EN', 'X-WR-CALNAME:Car reminders'];
  for (const v of vehicles)
    for (const r of v.reminders) {
      if (!r.dueDate) continue;
      const d = r.dueDate.replace(/-/g, '');
      const end = new Date(Date.UTC(+r.dueDate.slice(0, 4), +r.dueDate.slice(5, 7) - 1, +r.dueDate.slice(8, 10) + 1)).toISOString().slice(0, 10).replace(/-/g, '');
      lines.push(
        'BEGIN:VEVENT',
        `UID:${r.id}-${d}@garage`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${d}`,
        `DTEND;VALUE=DATE:${end}`,
        `SUMMARY:${`${r.label} due: ${v.name} ${v.plate}`.replace(/[,;\\]/g, (c) => '\\' + c)}`,
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${r.label} due in a week`,
        'TRIGGER:-P7D',
        'END:VALARM',
        'END:VEVENT',
      );
    }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
