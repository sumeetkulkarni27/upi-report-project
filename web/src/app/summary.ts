import type { Transaction } from './api';
import { OWN_TRANSFER, UNCATEGORISED } from './categories';

export interface Row { name: string; value: number }

export const isSpend = (t: Transaction) => !t.isCredit && t.category !== OWN_TRANSFER;
/** Works in paise, so adding many amounts does not drift. */
export const sum = (list: Transaction[]) => list.reduce((total, t) => total + Math.round(t.amount * 100), 0) / 100;
export const inMonth = (list: Transaction[], month: string) => list.filter(t => t.date.startsWith(month));
/** The API uses the same rule in Transactions.cs. */
export const isMasked = (payee: string) => /x{4,}|\*{3,}/i.test(payee);

export function previousMonth(month: string): string {
  const [year, m] = month.split('-').map(Number);
  return m === 1 ? `${year - 1}-12` : `${year}-${String(m - 1).padStart(2, '0')}`;
}

export const daysInMonth = (month: string) => {
  const [year, m] = month.split('-').map(Number);
  return new Date(Date.UTC(year, m, 0)).getUTCDate();
};

function totalsBy(list: Transaction[], name: (t: Transaction) => string): Row[] {
  const groups = Map.groupBy(list, name);
  return [...groups].map(([key, items]) => ({ name: key, value: sum(items) })).sort((a, b) => b.value - a.value);
}

export const byCategory = (list: Transaction[]) => totalsBy(list.filter(isSpend), t => t.category);

/** Statements can print one payee in different letter cases, so those are counted together. */
export function topPayees(list: Transaction[], count = 5): Row[] {
  const spend = list.filter(isSpend);
  const shown = new Map(spend.map(t => [t.payee.toLowerCase(), t.payee]));
  return totalsBy(spend, t => t.payee.toLowerCase()).slice(0, count).map(r => ({ ...r, name: shown.get(r.name)! }));
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const byWeekday = (list: Transaction[]): Row[] => WEEKDAYS.map((name, i) => ({
  name, value: sum(list.filter(t => isSpend(t) && (new Date(t.date + 'T00:00Z').getUTCDay() + 6) % 7 === i)),
}));

/** One value per day of the month, starting with the 1st. */
export const byDay = (list: Transaction[], month: string): number[] =>
  Array.from({ length: daysInMonth(month) }, (_, i) =>
    sum(list.filter(t => isSpend(t) && t.date === `${month}-${String(i + 1).padStart(2, '0')}`)));

/** Spending for the latest months that have data, oldest first. Empty months in between are kept. */
export function byMonth(list: Transaction[], count = 12): Row[] {
  const months = list.map(t => t.date.slice(0, 7)).sort();
  if (!months.length) return [];
  const rows: Row[] = [];
  for (let m = months.at(-1)!; rows.length < count && m >= months[0]; m = previousMonth(m))
    rows.unshift({ name: m, value: sum(inMonth(list, m).filter(isSpend)) });
  return rows;
}

export function needsLabel(list: Transaction[]): Transaction[] {
  return list
    .filter(t => !t.reviewed && isSpend(t) && (t.category === UNCATEGORISED || isMasked(t.payee)))
    .sort((a, b) => b.amount - a.amount);
}

export function search(list: Transaction[], text: string, category: string): Transaction[] {
  const words = text.trim().toLowerCase();
  return list.filter(t =>
    (!words || t.payee.toLowerCase().includes(words) || (t.note ?? '').toLowerCase().includes(words)) &&
    (!category || (category === 'Received' ? t.isCredit : !t.isCredit && t.category === category)));
}

export function toCsv(list: Transaction[]): string {
  const cell = (value: string | number | null) => {
    // A leading = + - @ could run as a formula when the file opens in Excel.
    const safe = String(value ?? '').replace(/^[=+\-@\t\r]/, "'$&");
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const rows = [
    ['Date', 'Time', 'Payee', 'Type', 'Category', 'Amount', 'Note', 'UTR'],
    ...list.map(t => [t.date, t.time?.slice(0, 5) ?? '', t.payee, t.isCredit ? 'Received' : 'Paid', t.isCredit ? '' : t.category, t.amount, t.note, t.utr]),
  ];
  // The first character tells Excel that the file is UTF-8, so Indian scripts show correctly.
  return '\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n');
}

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
export const money = (n: number) => rupees.format(n);
export function shortMoney(n: number): string {
  for (const [size, unit] of [[1e7, 'Cr'], [1e5, 'L'], [1e3, 'k']] as const)
    if (n >= size) return `₹${+(n / size).toFixed(1)}${unit}`;
  return `₹${n}`;
}
export const monthLabel = (month: string, style: 'long' | 'short' = 'long') =>
  new Date(month + '-01T00:00Z').toLocaleDateString('en-IN', { month: style, year: style === 'long' ? 'numeric' : '2-digit', timeZone: 'UTC' });

/** Round axis values from zero up to at least the maximum. */
export function axisTicks(max: number): number[] {
  if (max <= 0) return [0];
  const rough = max / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map(n => n * power).find(s => s >= rough)!);
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

export interface Overview {
  total: number;
  received: number;
  net: number;
  payments: number;
  perSpendingDay: number;
  largest: number;
  /** Which days the data covers, because a statement may not cover the whole month. */
  coverage: string;
  /** How the total compares with the month before. Empty if that month has no data. */
  change: string;
}

export function overview(all: Transaction[], month: string): Overview {
  const list = inMonth(all, month);
  const spend = list.filter(isSpend);
  const total = sum(spend);
  const received = sum(list.filter(t => t.isCredit));
  const name = month && monthLabel(month);

  const days = list.map(t => +t.date.slice(8));
  const first = Math.min(...days), last = Math.max(...days);
  const coverage = !days.length ? '' : first === last ? `Data for ${first} ${name} only` : `Data from ${first} to ${last} ${name}`;

  const before = month ? inMonth(all, previousMonth(month)) : [];
  const diff = sum(spend) - sum(before.filter(isSpend));
  const change = !before.length ? ''
    : Math.round(diff) === 0 ? `Same as ${monthLabel(previousMonth(month))}`
    : `${money(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than ${monthLabel(previousMonth(month))}`;

  return {
    total, received, net: Math.round((received - total) * 100) / 100, payments: spend.length, coverage, change,
    perSpendingDay: spend.length ? total / new Set(spend.map(t => t.date)).size : 0,
    largest: Math.max(0, ...spend.map(t => t.amount)),
  };
}

export const dayLabel = (t: Transaction) =>
  new Date(t.date + 'T00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const timeLabel = (t: Transaction) => t.time
  ? new Date(`1970-01-01T${t.time}Z`).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }) : '';
