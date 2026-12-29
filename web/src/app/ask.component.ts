import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Answer } from './api';
import { ReportStore } from './store';

@Component({
  selector: 'app-ask',
  imports: [FormsModule],
  template: `
    <section aria-labelledby="ask">
      <h2 id="ask">Ask about your spending</h2>
      <form (ngSubmit)="ask()">
        <input name="question" placeholder="Which category cost the most?" aria-label="Question" maxlength="300" [(ngModel)]="question">
        <button class="primary" [disabled]="!consent() || !question().trim() || store.busy()">{{ asking() ? 'Asking…' : 'Ask' }}</button>
        <label><input type="checkbox" name="consent" [(ngModel)]="consent"> <span>Send my monthly category totals, month comparisons and this question to Anthropic’s AI</span></label>
      </form>
      <p class="quiet">Payee names, notes and reference numbers are not sent, so leave them out of your question. AI answers can be wrong.</p>
      <div role="status">
        @if (answer(); as a) {
          <p class="answer">{{ a.answer }}</p>
          @if (a.unverified.length) { <p class="check"><span aria-hidden="true">⚠ </span>Check before you rely on this: {{ a.unverified.join(', ') }} {{ a.unverified.length === 1 ? 'is' : 'are' }} not in your report.</p> }
        }
      </div>
    </section>`,
  styles: `
    section { padding: 1.4rem 1.5rem; margin-top: 1.5rem; background: var(--card); }
    form { display: flex; flex-wrap: wrap; gap: .6rem; } form > input { flex: 1 1 14rem; min-width: 0; } label { flex-basis: 100%; display: flex; gap: .5rem; align-items: baseline; }
    .answer { white-space: pre-wrap; max-width: 65ch; font-size: 1.1rem; } .check { color: var(--warn-ink); }
    @media (max-width: 46rem) { section { padding: 1.1rem 1rem; } }`,
})
export class AskComponent {
  readonly store = inject(ReportStore);
  readonly question = signal('');
  readonly consent = signal(false);
  readonly answer = signal<Answer | null>(null);
  readonly asking = signal(false);

  async ask() {
    if (!this.consent() || !this.question().trim()) return;
    this.answer.set(null);
    this.asking.set(true);
    this.answer.set(await this.store.ask(this.question(), this.consent()));
    this.asking.set(false);
  }
}
