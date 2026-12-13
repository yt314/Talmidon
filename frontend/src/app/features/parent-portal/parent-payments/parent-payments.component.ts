import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { TableModule } from 'primeng/table';
import { TabsModule } from 'primeng/tabs';
import { TagModule } from 'primeng/tag';
import { PageHeaderComponent } from '../../../shared/ui/page-header.component';
import { OpenCharge, Payment } from '../../payments/payments.models';
import { ParentPortalService } from '../parent-portal.service';
import { IsraelDatePipe } from '../../../core/i18n/israel-date.pipe';

@Component({
  selector: 'app-parent-payments',
  imports: [TableModule, TabsModule, TagModule, PageHeaderComponent, IsraelDatePipe],
  templateUrl: './parent-payments.component.html',
})
export class ParentPaymentsComponent implements OnInit {
  private readonly portalService = inject(ParentPortalService);

  protected readonly openCharges = signal<OpenCharge[]>([]);
  protected readonly openChargesLoading = signal(true);
  protected readonly payments = signal<Payment[]>([]);
  protected readonly paymentsLoading = signal(true);

  protected readonly openChargesTotal = computed(() =>
    this.openCharges().reduce((sum, c) => sum + c.amount, 0),
  );

  ngOnInit(): void {
    this.portalService.myOpenCharges().subscribe({
      next: (charges) => {
        this.openCharges.set(charges);
        this.openChargesLoading.set(false);
      },
      error: () => this.openChargesLoading.set(false),
    });
    this.portalService.myPayments().subscribe({
      next: (payments) => {
        this.payments.set(payments);
        this.paymentsLoading.set(false);
      },
      error: () => this.paymentsLoading.set(false),
    });
  }
}
