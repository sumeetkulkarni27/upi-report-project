import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ReportStore } from './store';

@Component({
  selector: 'app-account',
  imports: [FormsModule],
  template: `
    <footer>
      @switch (asking()) {
        @case ('transactions') {
          <p>Delete all your transactions, in every month? This cannot be undone. Your account and budget stay.</p>
          <button class="danger" [disabled]="store.busy()" (click)="deleteTransactions()">Yes, delete all</button> <button (click)="asking.set('')">Keep them</button>
        }
        @case ('account') {
          <form (ngSubmit)="deleteAccount()">
            <p>This deletes your account, transactions, notes and budget. It cannot be undone, so export any months you want to keep first.</p>
            <label>Password <input type="password" name="password" autocomplete="current-password" [(ngModel)]="password"></label>
            <button class="danger" [disabled]="!password() || store.busy()">Delete my account</button> <button type="button" (click)="cancel()">Keep my account</button>
          </form>
        }
        @default {
          @if (store.months().length) { <button class="link" (click)="asking.set('transactions')">Delete all transactions</button> }
          <button class="link" (click)="asking.set('account')">Delete account</button>
        }
      }
    </footer>`,
  styles: `
    footer { margin-top: 1.5rem; display: flex; flex-wrap: wrap; gap: .4rem 1.25rem; align-items: center; } p { flex-basis: 100%; }
    form { display: flex; flex-wrap: wrap; gap: .6rem; align-items: end; } label { display: grid; font-weight: 600; } input { font-weight: 400; }`,
})
export class AccountComponent {
  readonly store = inject(ReportStore);
  readonly asking = signal<'' | 'transactions' | 'account'>('');
  readonly password = signal('');

  cancel() { this.password.set(''); this.asking.set(''); }
  async deleteTransactions() { if (await this.store.deleteAll()) this.asking.set(''); }
  async deleteAccount() { await this.store.deleteAccount(this.password()); this.password.set(''); }
}
