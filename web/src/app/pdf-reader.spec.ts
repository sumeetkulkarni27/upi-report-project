import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseStatement } from './parser';
import { readPdfText, toLines } from './pdf-reader';

const piece = (str: string, x: number, y: number) => ({ str, transform: [1, 0, 0, 1, x, y] });

describe('toLines', () => {
  it('orders text by position, not by the order in the file', () => {
    expect(toLines([piece('INR 20', 400, 700), piece('09:15 AM', 40, 688), piece('Paid to A', 140, 701), piece('Nov 01, 2026', 40, 700)]))
      .toBe('Nov 01, 2026 Paid to A INR 20\n09:15 AM');
  });
});

describe('sample PDFs (made-up data)', () => {
  const bytes = () => new Uint8Array(readFileSync('fixtures/phonepe-style-sample.pdf'));

  it('reads every transaction', async () => {
    const { transactions, unread } = parseStatement(await readPdfText(bytes()));
    expect(unread).toBe(0);
    expect(transactions.map(t => [t.key, t.date, t.payee, t.amount, t.isCredit, t.category])).toEqual([
      ['SAMPLE0001', '2026-11-01', 'Ramesh Kirana Store', 640, false, 'Groceries'],
      ['SAMPLE0002', '2026-11-02', 'Swiggy', 386, false, 'Food'],
      ['SAMPLE0003', '2026-11-03', 'Demo Friend', 500, true, 'Uncategorised'],
      ['SAMPLE0004', '2026-11-05', 'Uber', 214, false, 'Travel'],
      ['SAMPLE0005', '2026-11-07', 'Mobile Recharge', 349, false, 'Bills and recharge'],
      ['SAMPLE0006', '2026-11-09', 'Amazon', 1299, false, 'Shopping'],
      ['SAMPLE0007', '2026-11-12', 'Demo Medical Store', 275, false, 'Health'],
      ['SAMPLE0008', '2026-11-14', 'BookMyShow', 560, false, 'Entertainment'],
      ['SAMPLE0009', '2026-11-18', 'Indian Oil Petrol', 800, false, 'Travel'],
      ['SAMPLE0010', '2026-11-21', 'Zomato', 452, false, 'Food'],
      ['SAMPLE0011', '2026-11-25', 'Sunil Demo', 1000, false, 'People and shops'],
      ['SAMPLE0012', '2026-11-28', 'Blinkit', 523, false, 'Groceries'],
    ]);
    expect(transactions.filter(t => !t.isCredit).reduce((sum, t) => sum + t.amount, 0)).toBe(6498);
  });

  it('reads a two-page file in a Google Pay-like layout', async () => {
    const file = new Uint8Array(readFileSync('fixtures/gpay-style-sample.pdf'));
    const { transactions, unread } = parseStatement(await readPdfText(file));
    expect(unread).toBe(0);
    expect(transactions.map(t => [t.key.slice(-2), t.date.slice(5), t.time, t.payee, t.amount, t.isCredit])).toEqual([
      ['01', '10-03', '09:10:00', 'Ramesh Kirana Store', 720, false],
      ['02', '10-05', '10:00:00', 'XXXXXX4321', 2500, false],
      ['03', '10-05', '20:15:00', 'Tea Stall', 20, false],
      ['04', '10-05', '21:45:00', 'Tea Stall', 20, false],
      ['05', '10-09', '13:05:00', 'QR77812', 340.5, false],
      ['06', '10-12', '11:30:00', 'Demo Bank 0000', 5000, false],
      ['07', '10-18', '19:20:00', 'Demo Friend', 1200, true],
      ['08', '10-21', '18:40:00', 'Uber', 310, false],
      ['09', '10-27', '00:05:00', 'Zomato', 615, false],
      ['10', '10-30', '16:00:00', 'Amazon', 299, true],
    ]);
  });

  it('reports a file that is not a PDF', async () =>
    await expect(readPdfText(new TextEncoder().encode('not a pdf'))).rejects.toThrow('could not be opened'));
});
