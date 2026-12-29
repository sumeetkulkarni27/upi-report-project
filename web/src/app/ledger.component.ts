import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Transaction } from './api';
import { CATEGORIES } from './categories';
import { ReportStore } from './store';
import { dayLabel, money, search, timeLabel, toCsv } from './summary';

const PAGE = 50;

/** Every transaction of the month, laid out like a passbook page. */
@Component({
  selector: 'app-ledger',
  imports: [FormsModule],
  template: `
    <section aria-labelledby="ledger">
      <div class="head"><h2 id="ledger">Transactions</h2><button (click)="exportCsv()">Export CSV</button></div>
      <div class="tools">
        <input type="search" placeholder="Search payee or note" aria-label="Search payee or note" [(ngModel)]="text">
        <select aria-label="Filter by category" [(ngModel)]="filter"><option value="">All categories</option><option>Received</option>@for (c of categories; track c) { <option>{{ c }}</option> }</select>
        <span role="status">{{ found().length }} of {{ store.list().length }}</span>
      </div>
      @if (found().length) {
        <table>
          <thead><tr><th scope="col">Date</th><th scope="col">Payee and note</th><th scope="col">Category</th><th scope="col" class="num">Paid</th><th scope="col" class="num">Received</th></tr></thead>
          <tbody>
            @for (t of shown(); track t.id) {
              <tr>
                <td class="date">{{ dayLabel(t) }}<small>{{ timeLabel(t) }}</small></td>
                <td class="who"><strong>{{ t.payee }}</strong>
                  <input #n placeholder="Add a note" maxlength="300" [value]="t.note ?? ''" [attr.aria-label]="'Note for ' + t.payee" (change)="note(t, n)"></td>
                <td class="cat">@if (!t.isCredit) {
                  <select #c [attr.aria-label]="'Category for ' + t.payee" (change)="categorise(t, c)">@for (x of categories; track x) { <option [value]="x" [selected]="x === t.category">{{ x }}</option> }</select> }</td>
                <td class="num paid">{{ t.isCredit ? '' : money(t.amount) }}</td>
                <td class="num got">@if (t.isCredit) { <span class="phone">Received </span>{{ money(t.amount) }} }</td>
              </tr>
            }
          </tbody>
        </table>
        @if (found().length > shown().length) { <button (click)="limit.set(limit() + ${PAGE})">Show ${PAGE} more</button> }
      } @else { <p>No transactions match. <button class="link" (click)="text.set(''); filter.set('')">Clear search and filter</button></p> }
      <p class="quiet">A new category also applies to that payee’s other payments. Choose “Own transfer” to leave money moved between your accounts out of spending.</p>
    </section>`,
  styles: `
    section { background: var(--card); padding: 1.4rem 1.5rem; margin-top: 1.5rem; }
    .head, .tools { display: flex; flex-wrap: wrap; gap: .6rem; align-items: center; } .head { justify-content: space-between; } h2 { margin: 0; }
    .tools { margin: .9rem 0; } .tools input { flex: 0 1 18rem; min-width: 0; } .tools span { color: var(--muted); }
    table { width: 100%; border-collapse: collapse; } th { text-align: left; color: var(--muted); font-weight: 400; border-bottom: 2px solid var(--axis); padding: .4rem .75rem; }
    td { border-bottom: 1px solid var(--line); padding: .45rem .75rem; vertical-align: middle; }
    td + td, th + th { border-left: 1px solid var(--line); } td:first-child, th:first-child { padding-left: 0; } td:last-child, th:last-child { padding-right: 0; }
    .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; } td.num { font-weight: 600; } .got { color: var(--accent); }
    .date { white-space: nowrap; } small { display: block; color: var(--muted); }
    .who { width: 45%; overflow-wrap: anywhere; } .who strong { display: block; }
    .who input { width: 100%; border-color: transparent; background: transparent; padding: 0 .4rem; margin-left: -.4rem; min-height: 1.9rem; border-radius: 3px; } .who input:hover, .who input:focus { border-color: var(--field); }
    .cat select { width: 12rem; } .phone { display: none; }
    @media (max-width: 46rem) {
      section { padding: 1.1rem 1rem; } thead { display: none; } table, tbody { display: block; }
      tr { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .1rem .75rem; border-bottom: 1px solid var(--line); padding: .7rem 0; } tr td { border: 0; padding: 0; }
      .who { grid-area: 1 / 1; width: auto; } .paid { grid-area: 1 / 2; } .got { grid-area: 1 / 2; } .paid:empty { display: none; } .date { grid-area: 2 / 1; align-self: center; color: var(--muted); } small { display: inline; margin-left: .4rem; } .cat { grid-area: 2 / 2; } .cat select { width: 10.5rem; }
      .who input { min-height: 2.4rem; } .phone { display: inline; font-weight: 400; }
    }`,
})
export class LedgerComponent {
  readonly store = inject(ReportStore);
  readonly categories = CATEGORIES;
  readonly money = money; readonly dayLabel = dayLabel; readonly timeLabel = timeLabel;
  readonly text = signal('');
  readonly filter = signal('');
  readonly limit = signal(PAGE);
  readonly found = computed(() => search(this.store.list(), this.text(), this.filter()));
  readonly shown = computed(() => this.found().slice(0, this.limit()));

  /** If saving fails, the control goes back to the saved value, so the page never shows an unsaved label as saved. */
  async categorise(t: Transaction, select: HTMLSelectElement) {
    if (!await this.store.label(t.id, { category: select.value })) select.value = t.category;
  }
  async note(t: Transaction, input: HTMLInputElement) {
    if (!await this.store.label(t.id, { note: input.value })) input.value = t.note ?? '';
  }

  exportCsv() {
    const url = URL.createObjectURL(new Blob([toCsv(this.store.list())], { type: 'text/csv' }));
    Object.assign(document.createElement('a'), { href: url, download: `upi-${this.store.month()}.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
