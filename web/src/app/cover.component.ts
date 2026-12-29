import { Component, computed, inject, output, signal } from '@angular/core';
import { ReportStore } from './store';
import { money, monthLabel, overview } from './summary';

/** The passbook cover: which month, how much was spent and how it compares with the budget. */
@Component({
  selector: 'app-cover',
  template: `
    <header>
      <div class="inner">
        <div class="top"><h1>UPI Spending Report</h1>
          @if (store.month()) { <button (click)="add.emit()">Add statements</button> }
          <button class="link" (click)="store.signOut()">Sign out</button></div>
        @if (store.month(); as month) {
          <div class="body">
            <div class="headline">
              <div class="months">
                <button aria-label="Earlier month" [disabled]="!older()" (click)="store.month.set(older()!)">‹</button>
                <select aria-label="Month" [value]="month" #m (change)="store.month.set(m.value)">
                  @for (x of store.months(); track x) { <option [value]="x" [selected]="x === month">{{ monthLabel(x) }}</option> }</select>
                <button aria-label="Later month" [disabled]="!newer()" (click)="store.month.set(newer()!)">›</button>
              </div>
              <p class="total"><span class="sr">Total spent: </span>{{ money(view().total) }}</p>
              <p class="spent">spent{{ view().change ? ', ' + view().change : '' }}</p>
              <p class="coverage">{{ view().coverage }}</p>
            </div>
            <div class="side">
              @if (editing()) {
                <form (submit)="$event.preventDefault(); save(b.value)">
                  <label>Monthly budget (₹) <input #b type="number" min="1" max="99999999" step="any" inputmode="decimal" [value]="store.budget() ?? ''"></label>
                  <button>Save budget</button><button type="button" class="link" (click)="editing.set(false)">Cancel</button>
                  <p>Leave it empty to remove the budget.</p>
                </form>
              } @else {
                @if (store.budget(); as limit) {
                  <p class="budget">@if (view().total > limit) { <strong><span aria-hidden="true">⚠ </span>{{ money(view().total - limit) }} over budget</strong> } @else { <strong>{{ money(limit - view().total) }} left</strong> }
                    of {{ money(limit) }} <button class="link" (click)="editing.set(true)">Change budget</button></p>
                  <div class="meter" aria-hidden="true"><span [class.over]="view().total > limit" [style.width.%]="view().total / limit * 100"></span></div>
                } @else { <button (click)="editing.set(true)">Set a monthly budget</button> }
              }
              <dl>
                <div><dt>Received</dt><dd>{{ money(view().received) }}</dd></div>
                <div><dt>Net flow</dt><dd>{{ view().net > 0 ? '+' : '' }}{{ money(view().net) }}</dd></div>
                <div><dt>Payments</dt><dd>{{ view().payments }}</dd></div>
                <div><dt>Average per spending day</dt><dd>{{ money(view().perSpendingDay) }}</dd></div>
                <div><dt>Largest payment</dt><dd>{{ money(view().largest) }}</dd></div>
              </dl>
            </div>
          </div>
        }
      </div>
    </header>`,
  styles: `
    header { background: var(--cover); color: var(--on-cover); }
    .inner { max-width: 72rem; margin: auto; padding: 1rem 1.25rem 2rem; }
    .top { display: flex; flex-wrap: wrap; gap: .5rem 1rem; align-items: center; } h1 { font-size: 1.1rem; margin: 0 auto 0 0; }
    button, select, input { background: transparent; color: inherit; border-color: var(--cover-line); }
    button:hover:not(:disabled), select:hover { background: var(--cover-hover); }
    :focus-visible { outline-color: var(--on-cover); }
    option { background: var(--card); color: var(--ink); }
    .link { color: inherit; border-color: transparent; }
    .body { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 2rem 4rem; padding-top: 2rem; align-items: end; }
    .months { display: flex; gap: .4rem; } .months select { font-size: 1.1rem; font-weight: 600; } .months button { font-size: 1.4rem; line-height: 1; min-width: 2.75rem; }
    .total { font-size: clamp(3.4rem, 9vw, 6rem); font-weight: 600; line-height: 1; margin: 1.5rem 0 .4rem; letter-spacing: -.02em; }
    .spent { font-size: 1.15rem; margin: 0; } .coverage { margin: .1rem 0 0; color: var(--cover-muted); }
    .budget { margin: 0 0 .5rem; } .budget .link { padding: 0 .3rem; text-decoration: underline; text-underline-offset: 3px; }
    .meter { height: .6rem; background: var(--cover-line); border-radius: 2px; overflow: hidden; } .meter span { display: block; height: 100%; max-width: 100%; background: var(--on-cover); } .meter .over { background: var(--marigold); }
    form { display: flex; flex-wrap: wrap; gap: .6rem; align-items: end; } form label { display: grid; } form p { flex-basis: 100%; margin: 0; color: var(--cover-muted); }
    dl { margin: 1.25rem 0 0; } dl div { display: flex; justify-content: space-between; gap: 1rem; border-top: 1px solid var(--cover-line); padding: .3rem 0; } dd { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; }
    @media (max-width: 46rem) { .body { grid-template-columns: minmax(0, 1fr); padding-top: 1.25rem; } .inner { padding-bottom: 1.25rem; } .total { margin-top: 1rem; } h1 { flex-basis: 100%; } .months select { flex: 1; min-width: 0; } }`,
})
export class CoverComponent {
  readonly store = inject(ReportStore);
  readonly add = output();
  readonly money = money;
  readonly monthLabel = monthLabel;
  readonly editing = signal(false);
  readonly view = computed(() => overview(this.store.transactions(), this.store.month()));
  private readonly at = computed(() => this.store.months().indexOf(this.store.month()));
  readonly older = computed(() => this.store.months()[this.at() + 1]);
  readonly newer = computed(() => this.store.months()[this.at() - 1]);

  async save(text: string) {
    if (await this.store.setBudget(text.trim() ? Number(text) : null)) this.editing.set(false);
  }
}
