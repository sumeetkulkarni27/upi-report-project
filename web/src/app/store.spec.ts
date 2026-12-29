import '@angular/compiler';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, type Transaction } from './api';
import { ReportStore } from './store';

const row = (over: Partial<Transaction> = {}): Transaction => ({
  id: 1, date: '2026-11-02', time: null, payee: 'Uber', amount: 10, isCredit: false, category: 'Travel', note: null, utr: null, reviewed: false, ...over,
});

/** A small fake server that remembers labels. */
async function signedInStore() {
  let saved = [row()];
  vi.spyOn(api, 'list').mockImplementation(async () => saved.map(t => ({ ...t })));
  vi.spyOn(api, 'budget').mockResolvedValue(null);
  const label = vi.spyOn(api, 'label').mockImplementation(async (id, category, note) => {
    saved = saved.map(t => t.id === id ? { ...t, category, note } : t);
  });
  const store = new ReportStore();
  await store.start();
  return { store, label };
}

describe('ReportStore', () => {
  afterEach(() => vi.restoreAllMocks());

  it('keeps both edits when a note follows a category change at once', async () => {
    const { store } = await signedInStore();
    await Promise.all([store.label(1, { category: 'Food' }), store.label(1, { note: ' airport ' })]);
    expect(store.transactions()[0]).toMatchObject({ category: 'Food', note: 'airport' });
  });

  it('reports a failed save and carries on with the next one', async () => {
    const { store, label } = await signedInStore();
    label.mockRejectedValueOnce(new ApiError(500, 'Broken'));
    expect(await store.label(1, { category: 'Food' })).toBe(false);
    expect(store.message()).toBe('Broken');
    expect(store.busy()).toBe(false);
    expect(await store.label(1, { category: 'Rent' })).toBe(true);
    expect(store.transactions()[0].category).toBe('Rent');
  });

  it('clears all data when the sign-in has expired', async () => {
    const { store, label } = await signedInStore();
    label.mockRejectedValueOnce(new ApiError(401, 'Please sign in.'));
    await store.label(1, { note: 'x' });
    expect(store.state()).toBe('signedOut');
    expect(store.transactions()).toEqual([]);
  });
});
