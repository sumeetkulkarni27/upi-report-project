import { Component, computed, inject, signal } from '@angular/core';
import { CATEGORIES } from './categories';
import { ReportStore } from './store';
import { dayLabel, money, needsLabel, sum, timeLabel } from './summary';

@Component({
  selector: 'app-label-queue',
  template: `
    @if (queue().length) {
      <section aria-labelledby="queue">
        <h2 id="queue">{{ queue().length }} {{ queue().length === 1 ? 'payment needs' : 'payments need' }} a label</h2>
        <p class="quiet">{{ money(total()) }} in total, largest first. Choose a category, add a note if it helps, then press Done.</p>
        <ul>
          @for (t of shown(); track t.id) {
            <li>
              <div class="what"><strong>{{ money(t.amount) }} to {{ t.payee }}</strong>
                <small>{{ dayLabel(t) }}{{ t.time ? ', ' + timeLabel(t) : '' }}{{ t.utr ? ', UTR ' + t.utr : '' }}</small></div>
              <input #n placeholder="What was it for?" maxlength="300" [value]="t.note ?? ''" [attr.aria-label]="'What was the payment to ' + t.payee + ' for?'">
              <select #c [attr.aria-label]="'Label for ' + t.payee">@for (x of categories; track x) { <option [value]="x" [selected]="x === t.category">{{ x }}</option> }</select>
              <button class="primary" [attr.aria-label]="'Done with ' + t.payee" (click)="store.label(t.id, { category: c.value, note: n.value }, true)">Done</button>
            </li>
          }
        </ul>
        @if (queue().length > shown().length) { <button (click)="all.set(true)">Show all {{ queue().length }}</button> }
      </section>
    }`,
  styles: `
    section { background: var(--card); border-left: 6px solid var(--marigold); padding: 1.25rem 1.5rem; margin-top: 1.5rem; }
    ul { list-style: none; margin: .75rem 0; padding: 0; }
    li { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) 12rem auto; gap: .6rem; align-items: center; border-top: 1px solid var(--line); padding: .7rem 0; }
    .what { overflow-wrap: anywhere; } small { display: block; color: var(--muted); }
    @media (max-width: 46rem) { section { padding: 1rem; } li { grid-template-columns: minmax(0, 1fr) auto; } .what, input { grid-column: 1 / -1; } }`,
})
export class LabelQueueComponent {
  readonly store = inject(ReportStore);
  readonly categories = CATEGORIES;
  readonly money = money; readonly dayLabel = dayLabel; readonly timeLabel = timeLabel;
  readonly all = signal(false);
  readonly queue = computed(() => needsLabel(this.store.list()));
  readonly shown = computed(() => this.all() ? this.queue() : this.queue().slice(0, 5));
  readonly total = computed(() => sum(this.queue()));
}
