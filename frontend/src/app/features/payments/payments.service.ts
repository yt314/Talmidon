import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CreatePaymentRequest,
  OpenCharge,
  OpenChargeSummary,
  Payment,
  PaymentDetail,
} from './payments.models';

@Injectable({ providedIn: 'root' })
export class PaymentsService {
  private readonly http = inject(HttpClient);
  private readonly api = `${environment.apiUrl}/payments`;

  /** ללא parentId מחזיר את כל החיובים הפתוחים של המורה (כל ההורים). */
  openCharges(parentId?: string): Observable<OpenCharge[]> {
    let params = new HttpParams();
    if (parentId) params = params.set('parentId', parentId);
    return this.http.get<OpenCharge[]>(`${this.api}/open-charges`, { params });
  }

  /** סיכום החוב הפתוח לפי הורה — מה שנטען כשנכנסים למסך. */
  openChargesSummary(): Observable<OpenChargeSummary[]> {
    return this.http.get<OpenChargeSummary[]>(`${this.api}/open-charges/summary`);
  }

  list(): Observable<Payment[]> {
    return this.http.get<Payment[]>(this.api);
  }

  getById(id: string): Observable<PaymentDetail> {
    return this.http.get<PaymentDetail>(`${this.api}/${id}`);
  }

  create(request: CreatePaymentRequest): Observable<Payment> {
    return this.http.post<Payment>(this.api, request);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.api}/${id}`);
  }

  sendMonthlyReminders(): Observable<{ sentCount: number }> {
    return this.http.post<{ sentCount: number }>(`${this.api}/send-monthly-reminders`, {});
  }
}
