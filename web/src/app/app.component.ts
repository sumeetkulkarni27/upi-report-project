import { Component, inject, signal, viewChild, type ElementRef, type OnInit } from '@angular/core';
import { AskComponent } from './ask.component';
import { ChartsComponent } from './charts/charts.component';
import { AccountComponent } from './account.component';
import { CoverComponent } from './cover.component';
import { LabelQueueComponent } from './label-queue.component';
import { LedgerComponent } from './ledger.component';
import { SignInComponent } from './sign-in.component';
import { ReportStore } from './store';
import { UploadComponent } from './upload.component';

@Component({
  selector: 'app-root',
  imports: [AccountComponent, AskComponent, ChartsComponent, CoverComponent, LabelQueueComponent, LedgerComponent, SignInComponent, UploadComponent],
  templateUrl: './app.component.html',
})
export class AppComponent implements OnInit {
  readonly store = inject(ReportStore);
  readonly adding = signal(false);
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');

  ngOnInit() { return this.store.start(); }

  openUpload() { this.adding.set(true); this.dialog()?.nativeElement.showModal(); }
}
