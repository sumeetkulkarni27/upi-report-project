import { Component, computed, inject } from '@angular/core';
import { ReportStore } from '../store';
import { byCategory, byDay, byMonth, byWeekday, monthLabel, topPayees } from '../summary';
import { BarListComponent } from './bar-list.component';
import { ColumnChartComponent } from './column-chart.component';

@Component({
  selector: 'app-charts',
  imports: [BarListComponent, ColumnChartComponent],
  template: `
    <section class="wide"><h2>Day by day</h2><app-column-chart [columns]="days()" label="Daily spending" /></section>
    <section><h2>Categories</h2><app-bar-list [rows]="categories()" /></section>
    <section><h2>Top payees</h2><app-bar-list [rows]="payees()" /></section>
    <section><h2>Days of the week</h2><app-bar-list [rows]="weekdays()" /></section>
    <section><h2>Month by month</h2><app-column-chart [columns]="trend()" label="Monthly spending" /></section>`,
  styles: `
    :host { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 3rem; background: var(--card); padding: 0 1.5rem; margin-top: 1.5rem; }
    section { padding: 1.4rem 0; border-top: 1px solid var(--line); min-width: 0; } .wide { grid-column: 1 / -1; border: 0; }
    @media (max-width: 46rem) { :host { grid-template-columns: minmax(0, 1fr); padding: 0 1rem; } }`,
})
export class ChartsComponent {
  private readonly store = inject(ReportStore);
  readonly categories = computed(() => byCategory(this.store.list()));
  readonly payees = computed(() => topPayees(this.store.list()));
  readonly weekdays = computed(() => byWeekday(this.store.list()));
  readonly days = computed(() => {
    const name = monthLabel(this.store.month());
    return byDay(this.store.list(), this.store.month()).map((value, i) => ({
      value, name: `on ${i + 1} ${name}`, tick: i === 0 || (i + 1) % 5 === 0 && i < 30 ? String(i + 1) : '',
    }));
  });
  readonly trend = computed(() => byMonth(this.store.transactions()).map((r, i, all) => ({
    value: r.value, name: `in ${monthLabel(r.name)}`, muted: r.name !== this.store.month(),
    tick: all.length <= 6 || (all.length - 1 - i) % 3 === 0 ? monthLabel(r.name, 'short') : '',
  })));
}
