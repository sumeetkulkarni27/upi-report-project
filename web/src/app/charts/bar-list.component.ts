import { Component, computed, input } from '@angular/core';
import { money, type Row } from '../summary';

/** Horizontal bars with every value printed, for categories, payees and weekdays. */
@Component({
  selector: 'app-bar-list',
  template: `
    <ul>
      @for (r of rows(); track r.name) {
        <li [title]="share(r.value)">
          <span class="name">{{ r.name }}</span>
          <span class="track"><span class="bar" [style.width.%]="r.value / max() * 100"></span></span>
          <span class="value">{{ money(r.value) }}</span>
        </li>
      }
    </ul>`,
  styles: `
    ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, max-content) minmax(3rem, 1fr) max-content; column-gap: .75rem; }
    li { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; padding: .35rem 0; border-radius: 6px; }
    li:hover { background: var(--page); }
    .name { overflow-wrap: anywhere; max-width: 11rem; }
    .track { height: .9rem; border-left: 1px solid var(--axis); }
    .bar { display: block; height: 100%; background: var(--series); border-radius: 0 4px 4px 0; }
    .value { text-align: right; font-variant-numeric: tabular-nums; }
  `,
})
export class BarListComponent {
  readonly rows = input.required<Row[]>();
  readonly money = money;
  readonly max = computed(() => Math.max(1, ...this.rows().map(r => r.value)));
  private readonly total = computed(() => this.rows().reduce((a, r) => a + r.value, 0) || 1);
  share(value: number) { return `${Math.round(value / this.total() * 100)}% of the total shown`; }
}
