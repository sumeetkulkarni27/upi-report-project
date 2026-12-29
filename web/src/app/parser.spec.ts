import { describe, expect, it } from 'vitest';
import { guessCategory, UNCATEGORISED } from './categories';
import { parseStatement } from './parser';

const one = (text: string) => {
  const { transactions } = parseStatement(text);
  expect(transactions).toHaveLength(1);
  return transactions[0];
};

describe('PhonePe-style text', () => {
  it('reads a payment', () => {
    expect(one('Nov 02, 2026 Paid to Swiggy DEBIT ₹1,420.50\n10:15 AM Transaction ID T2611021015\nUTR No. 412345678901')).toEqual({
      key: 'T2611021015', date: '2026-11-02', time: '10:15:00', payee: 'Swiggy', amount: 1420.5,
      isCredit: false, category: 'Food', utr: '412345678901',
    });
  });

  it('keeps two equal payments with different IDs, with or without a colon', () => {
    const { transactions } = parseStatement(
      'Nov 02, 2026 Paid to Tea Stall DEBIT ₹20\n10:15 AM Transaction ID T2611021015\n' +
      'Nov 02, 2026 Paid to Tea Stall DEBIT ₹20\n05:40 PM Transaction ID : T2611021740');
    expect(transactions.map(t => t.key)).toEqual(['T2611021015', 'T2611021740']);
  });

  it.each([['12:05 AM', '00:05:00'], ['12:30 pm', '12:30:00'], ['09:05 PM', '21:05:00'], ['13:99 PM', null]])('reads the time %s', (shown, time) =>
    expect(one(`Nov 02, 2026 Paid to Swiggy DEBIT ₹20\n${shown} Transaction ID T2611021015`).time).toBe(time));

  it('reads "Paid -" rows', () => expect(one('Nov 07, 2026 Paid - Mobile Recharge Debit INR 349.00').payee).toBe('Mobile Recharge'));
});

describe('Google Pay-style text', () => {
  it('reads a payment', () => {
    expect(one('02 Nov, 2026 Paid to Uber ₹240\n10:15 AM UPI Transaction ID: 412345678901\nPaid by Demo Bank 1234')).toMatchObject({
      key: '412345678901', date: '2026-11-02', payee: 'Uber', amount: 240, utr: '412345678901', category: 'Travel',
    });
  });

  it('reads details on separate lines', () => {
    expect(one('02 Nov, 2026\n10:15 AM\nPaid to Uber\n₹240\nUPI Transaction ID: 412345678901')).toMatchObject({ payee: 'Uber', amount: 240 });
  });
});

describe('equal payments without an ID', () => {
  it('uses a time printed above the payment', () => {
    const { transactions } = parseStatement('02 Nov, 2026\n10:15 AM\nPaid to Tea Stall ₹20\n05:40 PM\nPaid to Tea Stall ₹20');
    expect(transactions.map(t => t.key)).toEqual(['2026-11-02|10:15 AM|Tea Stall|20', '2026-11-02|05:40 PM|Tea Stall|20']);
  });

  it('uses the order when there is no time, and gives the same keys every time', () => {
    const text = '02 Nov, 2026 Paid to Tea Stall ₹20\n02 Nov, 2026 Paid to Tea Stall ₹20';
    const keys = parseStatement(text).transactions.map(t => t.key);
    expect(new Set(keys).size).toBe(2);
    expect(parseStatement(text).transactions.map(t => t.key)).toEqual(keys);
  });
});

describe('kinds of transaction', () => {
  it.each([
    ['Payment to Swiggy', false, 'Food'],
    ['Received from Demo Friend', true, UNCATEGORISED],
    ['Refund from Amazon', true, UNCATEGORISED],
    ['Self transfer to Demo Bank', false, 'Own transfer'],
  ])('%s', (row, isCredit, category) =>
    expect(one(`02 Nov, 2026 ${row} ₹99`)).toMatchObject({ isCredit, category, amount: 99 }));
});

describe('awkward layouts', () => {
  it('keeps a payee that starts with Credit', () =>
    expect(one('Nov 02, 2026 Paid to Credit Card Bill Debit INR 5000').payee).toBe('Credit Card Bill'));

  it('joins a payee that wraps onto a second line', () =>
    expect(one('02 Nov, 2026 Paid to Sharma Kirana\nStore ₹650').payee).toBe('Sharma Kirana Store'));

  it('does not mistake the statement period for a payment date', () =>
    expect(one('01 November 2026 - 30 November 2026\nPaid to A Shop ₹10\n05 Nov, 2026').date).toBe('2026-11-05'));

  it('reads dates printed below each payment', () => {
    const { transactions } = parseStatement('Paid to Swiggy ₹420\n02 Nov, 2026\nPaid to Uber ₹200\n03 Nov, 2026');
    expect(transactions.map(t => [t.payee, t.date])).toEqual([['Swiggy', '2026-11-02'], ['Uber', '2026-11-03']]);
  });

  it('does not start a payment inside a note', () =>
    expect(one('02 Nov, 2026 Paid to Ravi Demo ₹50\nMessage: Paid to Ravi for lunch')).toMatchObject({ payee: 'Ravi Demo', category: 'Food' }));

  it('accepts Sept and rejects impossible dates', () => {
    expect(one('02 Sept, 2026 Paid to A Shop ₹1').date).toBe('2026-09-02');
    expect(parseStatement('31 Nov, 2026 Paid to A Shop ₹1')).toEqual({ transactions: [], unread: 1 });
  });

  it('counts rows it cannot read', () => {
    expect(parseStatement('Nov 02, 2026 Paid to Swiggy Debit INR 10\nNov 03, 2026 Unknown thing Debit INR 20').unread).toBe(1);
    expect(parseStatement('No payments here')).toEqual({ transactions: [], unread: 0 });
  });
});

describe('guessCategory', () => {
  it.each([
    ['Smart Kumar', 'People and shops'], ['Corporation Bank', 'People and shops'], ['Chaitanya Demo', 'People and shops'],
    ['Racecourse Road Shop', 'People and shops'], ['Steam', UNCATEGORISED], ['D-Mart', 'Groceries'],
    ['Demo Tea Stall', 'Food'], ['HP Petrol', 'Travel'], ['Demo Medical Store', 'Health'], ['BookMyShow', 'Entertainment'],
  ])('%s is %s', (payee, category) => expect(guessCategory(payee)).toBe(category));

  it('prefers the note', () => expect(guessCategory('Ravi Demo', 'house rent')).toBe('Rent'));
});
