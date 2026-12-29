import { guessCategory, OWN_TRANSFER, UNCATEGORISED } from './categories';

/** What the API accepts for one transaction. */
export interface NewTransaction {
  key: string;
  date: string;
  /** HH:mm:ss, or null if the statement does not show it. */
  time: string | null;
  payee: string;
  amount: number;
  isCredit: boolean;
  category: string;
  utr: string;
}

export interface ParseResult {
  transactions: NewTransaction[];
  /** Rows that look like a payment but could not be read. The user is told about these. */
  unread: number;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]{0,6}';
const DATE = `(?:\\d{1,2} ${MONTH},? \\d{4}|${MONTH} \\d{1,2},? \\d{4})`;
const AMOUNT = '(?:₹|\\bINR\\b|\\bRs\\b\\.?)\\s*(\\d[\\d,]*(?:\\.\\d{1,2})?)';
const TIME = /\b\d{1,2}:\d{2}(?::\d{2})?\s*[AP]M\b/i;

// The words that start a transaction, and what they mean.
const ACTIONS: { words: string; credit?: boolean; own?: boolean }[] = [
  { words: 'Self transfer to', own: true },
  { words: 'Refund received from', credit: true },
  { words: 'Refund from', credit: true },
  { words: 'Received from', credit: true },
  { words: 'Paid to' },
  { words: 'Paid -' },
  { words: 'Payment to' },
  { words: 'Money sent to' },
  { words: 'Sent to' },
  { words: 'Transferred to' },
  { words: 'Transfer to' },
];
// An action only counts at the start of a line, after an optional date and time.
// This stops a note such as "Message: paid to Ravi" from starting a new transaction.
const ACTION = new RegExp(
  `^((?:${DATE})?[ ,|]*(?:\\d{1,2}:\\d{2}(?::\\d{2})?\\s*[AaPp][Mm])?[ ,|]*)(${ACTIONS.map(a => a.words).join('|')}) `, 'gm');

function toIsoDate(text: string): string | null {
  const day = Number(/\b(\d{1,2})\b(?!\d)/.exec(text)?.[1]);
  const month = MONTHS.indexOf(/[A-Za-z]{3}/.exec(text)?.[0].toLowerCase() ?? '') + 1;
  const year = Number(/\b(\d{4})\b/.exec(text)?.[1]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (!month || date.getUTCDate() !== day || date.getUTCMonth() !== month - 1) return null;
  return date.toISOString().slice(0, 10);
}

function toIsoTime(text: string): string | null {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AP])M$/.exec(text);
  if (!m || +m[1] < 1 || +m[1] > 12 || +m[2] > 59 || +(m[3] ?? 0) > 59) return null;
  const hour = (+m[1] % 12) + (m[4] === 'P' ? 12 : 0);
  return `${String(hour).padStart(2, '0')}:${m[2]}:${m[3] ?? '00'}`;
}

/** Reads transactions from statement text that has one visual line per text line. */
export function parseStatement(raw: string): ParseResult {
  const text = raw
    .replace(/[^\S\n]+/g, ' ')
    .replace(/^ | $/gm, '')
    // The statement period would otherwise look like a transaction date.
    .replace(new RegExp(`${DATE} ?(?:-|–|—|to) ?${DATE}`, 'g'), '');

  const dates = [...text.matchAll(new RegExp(DATE, 'g'))].map(m => ({ index: m.index, value: m[0] }));
  const hits = [...text.matchAll(ACTION)].map(m => ({
    line: m.index,
    nameAt: m.index + m[0].length,
    action: ACTIONS.find(a => a.words === m[2])!,
  }));

  // Some layouts print the date below the payment instead of above it.
  const dateBelow = hits.length > 0 && !dates.some(d => d.index < hits[0].nameAt);

  const starts = hits.map((hit, i) => {
    if (dateBelow) return hit.line;
    const from = i ? hits[i - 1].nameAt : 0;
    const own = dates.findLast(d => d.index >= from && d.index < hit.nameAt);
    if (own) return own.index;
    // Several payments can share one date heading. Keep a time printed just above this one.
    const above = text.slice(from, hit.line).match(/\n(\d{1,2}:\d{2}(?::\d{2})? ?[AP]M)\n$/i);
    return above ? hit.line - above[1].length - 1 : hit.line;
  });

  const transactions: NewTransaction[] = [];
  const repeats = new Map<string, number>();
  let unread = 0;

  hits.forEach((hit, i) => {
    const end = starts[i + 1] ?? text.length;
    const block = text.slice(starts[i], end);
    const body = text.slice(hit.nameAt, end);

    const amountMatch = new RegExp(AMOUNT, 'i').exec(body);
    const amount = Number(amountMatch?.[1].replace(/,/g, ''));
    const dateText = dateBelow
      ? dates.find(d => d.index > hit.nameAt && d.index < end)?.value
      : dates.findLast(d => d.index < hit.nameAt)?.value;
    const date = dateText && toIsoDate(dateText);
    const payee = amountMatch ? readPayee(body, amountMatch.index) : '';
    if (!amountMatch || !(amount > 0) || !date || !payee) { unread++; return; }

    const id = /\b(?:Transaction ID|Reference Number)\s*:?\s*((?=\w*\d)\w{6,})/i.exec(block)?.[1];
    const utr = /\b(?:UTR(?: No\.?| Number)?|UPI Transaction ID|UPI Ref(?:erence)?(?: No\.?)?|Reference Number)\s*:?\s*(\d{9,})/i.exec(block)?.[1] ?? '';
    const time = TIME.exec(block)?.[0].toUpperCase() ?? '';
    const note = /\b(?:Note|Message|Remarks?)\s*:\s*(.+)/i.exec(body)?.[1] ?? '';
    const isCredit = !!hit.action.credit;

    // Without an ID, two equal payments on one day are told apart by their order.
    let key = id ?? '';
    if (!key) {
      const base = [date, time, payee, amount].join('|');
      const count = (repeats.get(base) ?? 0) + 1;
      repeats.set(base, count);
      key = count > 1 ? `${base}|${count}` : base;
    }

    transactions.push({
      key, date, time: toIsoTime(time), payee, amount, isCredit, utr,
      category: hit.action.own ? OWN_TRANSFER : isCredit ? UNCATEGORISED : guessCategory(payee, note),
    });
  });

  // Rows with a type and an amount, but with a heading this parser does not know.
  const typed = text.match(new RegExp(`\\b(?:Debit|Credit) ${AMOUNT}`, 'gi'))?.length ?? 0;
  unread = Math.max(unread, typed - transactions.length);

  return { transactions, unread };
}

/** The payee is everything between the action words and the amount, without the Debit/Credit column. */
function readPayee(body: string, amountAt: number): string {
  let name = body.slice(0, amountAt);
  // If other details come before the amount, only the first line is the payee.
  if (/\n.*(?::|\b(?:UTR|Debited|Credited|Transaction|Paid by)\b)/i.test(name)) name = name.split('\n')[0];
  return name.replace(/\s+/g, ' ').trim().replace(/ (?:Debit|Credit)$/i, '').slice(0, 200).trim();
}
