import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ReportStore } from './store';

@Component({
  selector: 'app-sign-in',
  imports: [FormsModule],
  template: `
    <main>
      <div class="intro">
        <h1>UPI Spending Report</h1>
        <p>Add your PhonePe or Google Pay statement and see where the money went.</p>
        <p>Your PDF is read in this browser and never uploaded. The transactions in it are saved to your account.</p>
      </div>
      <form (ngSubmit)="submit()">
        <h2>{{ creating() ? 'Create your account' : 'Sign in' }}</h2>
        <label>Email <input type="email" name="email" autocomplete="email" required [(ngModel)]="email"></label>
        <label>Password <input type="password" name="password" required [autocomplete]="creating() ? 'new-password' : 'current-password'"
          [attr.aria-describedby]="creating() ? 'rules' : null" [(ngModel)]="password"></label>
        @if (creating()) { <p id="rules" class="quiet">Use 8 or more characters with upper case, lower case, a number and a symbol.</p> }
        <button class="primary" type="submit" [disabled]="store.busy()">{{ creating() ? 'Create account' : 'Sign in' }}</button>
        <button class="link" type="button" (click)="creating.set(!creating())">{{ creating() ? 'I already have an account' : 'Create an account' }}</button>
      </form>
    </main>`,
  styles: `
    main { min-height: 100vh; display: grid; grid-template-columns: 1fr 1fr; }
    .intro { background: var(--cover); color: var(--on-cover); padding: 12vh clamp(1.5rem, 6vw, 5rem); }
    h1 { font-size: clamp(2.2rem, 5vw, 3.6rem); line-height: 1.1; margin: 0 0 1.5rem; max-width: 8ch; }
    .intro p { max-width: 34ch; font-size: 1.1rem; }
    form { display: grid; gap: 1rem; align-content: start; padding: 12vh clamp(1.5rem, 6vw, 5rem); max-width: 34rem; }
    h2 { font-size: 1.6rem; margin: 0; } p { margin: 0 0 1rem; } #rules { margin: -.5rem 0 0; }
    label { display: grid; gap: .25rem; font-weight: 600; } input { font-weight: 400; }
    .link { justify-self: start; }
    @media (max-width: 46rem) {
      main { grid-template-columns: 1fr; align-content: start; } .intro { padding: 2rem 1.25rem 1.25rem; } h1 { max-width: none; margin-bottom: .75rem; } .intro p { font-size: 1rem; }
      form { padding: 1.75rem 1.25rem; }
    }`,
})
export class SignInComponent {
  readonly store = inject(ReportStore);
  readonly email = signal('');
  readonly password = signal('');
  readonly creating = signal(false);

  submit() { return this.store.signIn(this.email(), this.password(), this.creating()); }
}
