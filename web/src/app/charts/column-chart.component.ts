import { Component, computed, input, signal } from '@angular/core';
import { axisTicks, money, shortMoney } from '../summary';

export interface Column {
  /** Text under the axis. Leave empty to skip it. */
  tick: string;
  /** Full name for the tooltip and the table. */
  name: string;
  value: number;
  muted?: boolean;
}

/** Vertical bars over time. Values show on hover, on tap, with the arrow keys and in the table. */
@Component({
  selector: 'app-column-chart',
  template: `
    <div class="plot" tabindex="0" role="group" [attr.aria-label]="label() + '. Use the left and right arrow keys to read values.'"
         (keydown.arrowright)="move(1, $event)" (keydown.arrowleft)="move(-1, $event)" (blur)="active.set(-1)" (pointerleave)="active.set(-1)">
      @for (t of ticks(); track t) {
        <span class="grid" [class.zero]="t === 0" [style.bottom.%]="t / top() * 100"><span>{{ shortMoney(t) }}</span></span>
      }
      <div class="columns">
        @for (c of columns(); track $index) {
          <span class="slot" (pointerenter)="active.set($index)" (pointerdown)="active.set($index)">
            <span class="col" [class.muted]="c.muted" [class.active]="active() === $index" [style.height.%]="c.value / top() * 100"></span>
          </span>
        }
      </div>
      @if (current(); as c) {
        <span class="tip" [style.left.%]="tipAt()"><b>{{ money(c.value) }}</b> {{ c.name }}</span>
      }
    </div>
    <div class="ticks" aria-hidden="true">@for (c of columns(); track $index) { <span><span>{{ c.tick }}</span></span> }</div>
    <span class="sr" aria-live="polite">@if (current(); as c) { {{ c.name }}: {{ money(c.value) }} }</span>
    <details><summary>Show as table</summary>
      <div class="scroll"><table><tbody>@for (c of columns(); track $index) { <tr><th scope="row">{{ c.name }}</th><td>{{ money(c.value) }}</td></tr> }</tbody></table></div>
    </details>`,
  styles: `
    .plot { position: relative; height: 11rem; margin: 2.2rem 0 0 3.2rem; }
    .grid { position: absolute; left: 0; right: 0; border-top: 1px solid var(--line); }
    .grid.zero { border-color: var(--axis); }
    .grid > span { position: absolute; right: 100%; top: -.65rem; padding-right: .5rem; color: var(--muted); font-size: .8rem; white-space: nowrap; }
    .columns { position: absolute; inset: 0; display: flex; }
    .slot { flex: 1; display: flex; align-items: flex-end; justify-content: center; padding: 0 1px; min-width: 0; }
    .col { width: 100%; max-width: 24px; background: var(--series); border-radius: 4px 4px 0 0; }
    .col.muted { background: var(--series-soft); }
    .col.active { outline: 2px solid var(--ink); outline-offset: 1px; }
    .tip { position: absolute; bottom: calc(100% + .3rem); transform: translateX(-50%); background: var(--ink); color: var(--card); border-radius: 6px; padding: .15rem .55rem; white-space: nowrap; font-size: .85rem; pointer-events: none; }
    .ticks { display: flex; margin-left: 3.2rem; height: 1.4rem; color: var(--muted); font-size: .8rem; }
    .ticks > span { flex: 1; display: flex; justify-content: center; min-width: 0; }
    .ticks > span > span { white-space: nowrap; }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    summary { cursor: pointer; color: var(--muted); font-size: .85rem; margin-top: .5rem; }
    .scroll { max-height: 14rem; overflow: auto; }
    table { width: 100%; border-collapse: collapse; } th { font-weight: 400; text-align: left; } td { text-align: right; font-variant-numeric: tabular-nums; }
    th, td { padding: .25rem 0; border-top: 1px solid var(--line); }
  `,
})
export class ColumnChartComponent {
  readonly columns = input.required<Column[]>();
  readonly label = input.required<string>();
  readonly money = money;
  readonly shortMoney = shortMoney;
  readonly active = signal(-1);
  readonly current = computed(() => this.columns()[this.active()]);
  readonly ticks = computed(() => axisTicks(Math.max(0, ...this.columns().map(c => c.value))));
  readonly top = computed(() => this.ticks().at(-1) || 1);
  /** Keeps the tooltip inside the chart at both ends. */
  readonly tipAt = computed(() => Math.min(82, Math.max(18, (this.active() + 0.5) / this.columns().length * 100)));

  move(step: number, event: Event) {
    event.preventDefault();
    const count = this.columns().length;
    if (!count) return;
    this.active.update(i => i < 0 ? (step > 0 ? 0 : count - 1) : Math.min(count - 1, Math.max(0, i + step)));
  }
}
