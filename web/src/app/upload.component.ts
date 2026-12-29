import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ReportStore, type FileResult } from './store';

/** Choose or drop statement PDFs. Locked files stay in the list, so only the password is needed to retry. */
@Component({
  selector: 'app-upload',
  imports: [FormsModule],
  template: `
    <label class="drop" [class.over]="over()" (dragover)="$event.preventDefault(); over.set(true)" (dragleave)="over.set(false)" (drop)="drop($event)">
      <strong>{{ store.busy() ? 'Reading your statements…' : 'Choose statement PDFs' }}</strong>
      <span>or drop them here. Use the original PhonePe or Google Pay download, not a screenshot.</span>
      <input class="sr" type="file" accept="application/pdf" multiple aria-label="Choose statement PDFs" [disabled]="store.busy()" (change)="choose($event)">
    </label>
    <div role="status">
      @if (results().length) {
        <ul>@for (r of results(); track $index) {
          <li><span aria-hidden="true" [class.warn]="!r.ok">{{ r.ok ? '✓' : '⚠' }}</span><span><strong>{{ r.file.name }}</strong> {{ r.message }}</span></li>
        }</ul>
      }
    </div>
    @if (locked().length) {
      <form (ngSubmit)="unlock()">
        <label>PDF password <input type="password" name="pdf" autocomplete="off" [(ngModel)]="password"></label>
        <button class="primary" [disabled]="!password() || store.busy()">Unlock</button>
        <p class="quiet">Used only in this browser. It is not saved or sent.</p>
      </form>
    }`,
  styles: `
    .drop { display: grid; gap: .2rem; padding: 1.75rem 1.25rem; border: 2px dashed var(--field); border-radius: 4px; cursor: pointer; position: relative; }
    .drop strong { font-size: 1.15rem; color: var(--accent); } .drop span { color: var(--muted); }
    .drop:hover, .over { border-color: var(--accent); background: var(--page); }
    .drop:focus-within { outline: 3px solid var(--accent); outline-offset: 2px; }
    ul { list-style: none; margin: 1rem 0 0; padding: 0; } li { display: flex; gap: .6rem; padding: .5rem 0; border-top: 1px solid var(--line); overflow-wrap: anywhere; }
    li strong { display: block; } .warn { color: var(--warn-ink); }
    form { display: flex; flex-wrap: wrap; gap: .6rem; align-items: end; border-top: 1px solid var(--line); padding-top: .9rem; }
    form label { display: grid; font-weight: 600; } form p { flex-basis: 100%; margin: 0; }`,
})
export class UploadComponent {
  readonly store = inject(ReportStore);
  readonly over = signal(false);
  readonly password = signal('');
  readonly results = signal<FileResult[]>([]);
  readonly locked = computed(() => this.results().filter(r => r.needsPassword).map(r => r.file));

  choose(event: Event) {
    const input = event.target as HTMLInputElement;
    const files = [...(input.files ?? [])];
    input.value = '';
    return this.read(files);
  }
  drop(event: DragEvent) {
    event.preventDefault();
    this.over.set(false);
    return this.read([...(event.dataTransfer?.files ?? [])]);
  }
  private async read(files: File[]) {
    if (files.length && !this.store.busy()) this.results.set(await this.store.addStatements(files, ''));
  }
  async unlock() {
    const done = this.results().filter(r => !r.needsPassword);
    const retried = await this.store.addStatements(this.locked(), this.password());
    this.password.set('');
    this.results.set([...retried, ...done]);
  }
}
