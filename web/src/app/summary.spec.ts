import { describe, expect, it } from 'vitest';
import type { Transaction } from './api';
import { axisTicks, byCategory, byDay, byMonth, byWeekday, needsLabel, overview, previousMonth, search, shortMoney, sum, toCsv, topPayees } from './summary';

let id = 0;
const tx = (over: Partial<Transaction> = {}): Transaction => ({
  id: ++id, date: '2026-11-02', time: '10:15:00', payee: 'Demo Shop', amount: 100, isCredit: false,
  category: 'Food', note: null, utr: null, reviewed: false, ...over,
});
const credit = tx({ isCredit: true, category: 'Uncategorised', amount: 999, payee: 'Demo Friend' });
const own = tx({ category: 'Own transfer', amount: 5000 });

describe('totals', () => {
  it('leaves received money and own transfers out of spending', () => {
    const list = [tx(), tx({ category: 'Travel', amount: 250 }), credit, own];
    expect(byCategory(list)).toEqual([{ name: 'Travel', value: 250 }, { name: 'Food', value: 100 }]);
    expect(topPayees(list)).toEqual([{ name: 'Demo Shop', value: 350 }]);
    expect(byMonth(list)).toEqual([{ name: '2026-11', value: 350 }]);
  });
  it('adds paise exactly', () => expect(sum([tx({ amount: 0.1 }), tx({ amount: 0.2 })])).toBe(0.3));
  it('joins payees that differ only in letter case', () =>
    expect(topPayees([tx(), tx({ payee: 'DEMO SHOP' })])).toHaveLength(1));
  it('puts 2 November 2026 on a Monday', () => expect(byWeekday([tx()])[0]).toEqual({ name: 'Mon', value: 100 }));
  it('has one value per day', () => {
    expect(byDay([tx()], '2026-11')).toHaveLength(30);
    expect(byDay([tx()], '2026-11')[1]).toBe(100);
    expect(byDay([], '2028-02')).toHaveLength(29);
  });
  it('keeps empty months in the trend and crosses a year', () => {
    expect(byMonth([tx({ date: '2026-11-30' }), tx({ date: '2027-01-01' })]).map(r => [r.name, r.value]))
      .toEqual([['2026-11', 100], ['2026-12', 0], ['2027-01', 100]]);
    expect(previousMonth('2027-01')).toBe('2026-12');
  });
});

describe('needsLabel', () => {
  it('lists unknown and masked payees, largest first, until they are checked', () => {
    const unknown = tx({ category: 'Uncategorised', amount: 50 });
    const masked = tx({ payee: 'XXXXXX1234', amount: 900 });
    const done = tx({ category: 'Uncategorised', reviewed: true });
    expect(needsLabel([unknown, masked, done, tx(), credit, own])).toEqual([masked, unknown]);
  });
});

describe('search', () => {
  const list = [tx({ payee: 'Swiggy' }), tx({ payee: 'Uber', category: 'Travel', note: 'Airport' }), credit];
  it('matches payee and note', () => {
    expect(search(list, ' swig', '').map(t => t.payee)).toEqual(['Swiggy']);
    expect(search(list, 'airport', '').map(t => t.payee)).toEqual(['Uber']);
  });
  it('filters by category or received', () => {
    expect(search(list, '', 'Travel').map(t => t.payee)).toEqual(['Uber']);
    expect(search(list, '', 'Received')).toEqual([credit]);
    expect(search(list, '', 'Uncategorised')).toEqual([]);
  });
});

describe('toCsv', () => {
  it('quotes values and disarms formulas', () => {
    const lines = toCsv([tx({ payee: '=HYPERLINK("x")', note: 'tea, milk', utr: '412345678901' })]).split('\r\n');
    expect(lines[0]).toBe('\ufeff"Date","Time","Payee","Type","Category","Amount","Note","UTR"');
    expect(lines[1]).toBe(`"2026-11-02","10:15","'=HYPERLINK(""x"")","Paid","Food","100","tea, milk","412345678901"`);
  });
});

describe('axis', () => {
  it('uses round steps that cover the maximum', () => {
    for (const max of [1, 7, 1299, 6498, 100000, 123456]) {
      const ticks = axisTicks(max);
      expect(ticks.at(-1)).toBeGreaterThanOrEqual(max);
      expect(ticks.length).toBeLessThanOrEqual(5);
    }
    expect(axisTicks(1299)).toEqual([0, 500, 1000, 1500]);
    expect(axisTicks(0)).toEqual([0]);
  });
  it('shortens rupees the Indian way', () => expect([500, 1500, 250000, 12000000].map(shortMoney)).toEqual(['₹500', '₹1.5k', '₹2.5L', '₹1.2Cr']));
});

describe('overview', () => {
  it('summarises a month and compares it with the one before', () => {
    const list = [tx(), tx({ date: '2026-11-20', amount: 300 }), credit, own, tx({ date: '2026-10-09', amount: 150 })];
    expect(overview(list, '2026-11')).toEqual({
      total: 400, received: 999, net: 599, payments: 2, perSpendingDay: 200, largest: 300,
      coverage: 'Data from 2 to 20 November 2026', change: '₹250 more than October 2026',
    });
    expect(overview(list, '2026-10')).toMatchObject({ coverage: 'Data for 9 October 2026 only', change: '' });
  });
  it('copes with no data', () => expect(overview([], '')).toMatchObject({ total: 0, largest: 0, perSpendingDay: 0, coverage: '', change: '' }));
});
