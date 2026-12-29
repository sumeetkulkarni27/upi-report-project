import { Injectable, computed, signal } from '@angular/core';
import { api, ApiError, type Answer, type Transaction } from './api';
import type { NewTransaction } from './parser';
import * as summary from './summary';

export interface FileResult { file: File; message: string; ok: boolean; needsPassword?: boolean }

/** Holds the signed-in user's data and every action that changes it. Components keep only their own form state. */
@Injectable({ providedIn: 'root' })
export class ReportStore {
  readonly state = signal<'loading' | 'signedOut' | 'signedIn'>('loading');
  readonly busy = signal(false);
  readonly message = signal('');

  readonly transactions = signal<Transaction[]>([]);
  readonly budget = signal<number | null>(null);
  readonly month = signal('');

  /** Newest first. */
  readonly months = computed(() => [...new Set(this.transactions().map(t => t.date.slice(0, 7)))].sort().reverse());
  readonly list = computed(() => summary.inMonth(this.transactions(), this.month()));

  private pending: Promise<unknown> = Promise.resolve();

  /** Runs one action at a time, so a quick second edit waits instead of being lost. Returns false if it failed. */
  private run(work: () => Promise<void>): Promise<boolean> {
    const result = this.pending.then(async () => {
      this.busy.set(true);
      this.message.set('');
      try {
        await work();
        return true;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) this.clear();
        this.message.set((e as Error).message);
        return false;
      } finally {
        this.busy.set(false);
      }
    });
    this.pending = result;
    return result;
  }

  private async refresh() {
    const [transactions, budget] = await Promise.all([api.list(), api.budget()]);
    this.transactions.set(transactions);
    this.budget.set(budget);
    if (!this.months().includes(this.month())) this.month.set(this.months()[0] ?? '');
  }

  private clear() {
    this.state.set('signedOut');
    this.transactions.set([]);
    this.budget.set(null);
    this.month.set('');
  }

  /** A saved sign-in cookie keeps the user signed in after a page reload. */
  async start() {
    try {
      await this.refresh();
      this.state.set('signedIn');
    } catch (e) {
      this.state.set('signedOut');
      if (!(e instanceof ApiError && e.status === 401)) this.message.set((e as Error).message);
    }
  }

  signIn(email: string, password: string, create: boolean) {
    return this.run(async () => {
      if (create) await api.register(email, password);
      await api.signIn(email, password);
      await this.refresh();
      this.state.set('signedIn');
    });
  }

  signOut() {
    return this.run(async () => { await api.signOut(); this.clear(); });
  }

  /** Reads the files in this browser and saves what they contain. Reports on each file. */
  async addStatements(files: File[], password: string): Promise<FileResult[]> {
    const results: FileResult[] = [];
    const firstUpload = !this.months().length;
    const saved = await this.run(async () => {
      // Loaded only when needed, because the PDF library is larger than the rest of the app.
      const { readStatement, StatementError } = await import('./pdf-reader');
      const read: { file: File; items: NewTransaction[]; unread: number }[] = [];
      for (const file of files) {
        try {
          const { transactions, unread } = await readStatement(file, password);
          if (transactions.length) read.push({ file, items: transactions, unread });
          else results.push({ file, ok: false, message: 'No transactions found. This layout may not be supported.' });
        } catch (e) {
          results.push({ file, ok: false, message: (e as Error).message, needsPassword: e instanceof StatementError && e.needsPassword });
        }
      }
      let newest = '';
      for (const { file, items, unread } of read) {
        const { added, skipped } = await api.add(items);
        const parts = [`${added} added`];
        if (skipped) parts.push(`${skipped} already saved`);
        if (unread) parts.push(`${unread} rows could not be read, so totals may be too low`);
        results.push({ file, ok: !unread, message: parts.join(', ') + '.' });
        if (added) newest = [newest, ...items.map(t => t.date.slice(0, 7))].sort().at(-1)!;
      }
      if (read.length) await this.refresh();
      if (newest) this.month.set(newest);
    });
    if (!saved) {
      const reported = new Set(results.map(r => r.file));
      for (const file of files) if (!reported.has(file)) results.push({ file, ok: false, message: `Not saved. ${this.message()}` });
    }
    // The first upload replaces the empty page and its file list, so show the report as a message.
    if (saved && firstUpload && this.months().length)
      this.message.set(results.map(r => `${r.file.name}: ${r.message}`).join(' '));
    return results;
  }

  /** Saves only what was edited. The rest comes from the latest saved values, so quick edits do not undo each other. */
  label(id: number, edit: { category?: string; note?: string }, done = false) {
    return this.run(async () => {
      const latest = this.transactions().find(t => t.id === id);
      if (!latest) return;
      const note = edit.note === undefined ? latest.note : edit.note.trim() || null;
      await api.label(id, edit.category ?? latest.category, note, done);
      await this.refresh();
    });
  }

  setBudget(amount: number | null) {
    return this.run(async () => { await api.setBudget(amount); this.budget.set(amount); });
  }

  deleteAll() {
    return this.run(async () => {
      await api.deleteAll();
      await this.refresh();
      this.message.set('All transactions deleted.');
    });
  }

  /** Deletes the account and everything in it, then shows the sign-in page. */
  deleteAccount(password: string) {
    return this.run(async () => {
      await api.deleteAccount(password);
      this.clear();
      this.message.set('Your account and all its data were deleted.');
    });
  }

  async ask(question: string, consent: boolean): Promise<Answer | null> {
    let answer: Answer | null = null;
    await this.run(async () => { answer = await api.ask(question, consent); });
    return answer;
  }
}
