import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CreateParentRequest,
  MyParentProfile,
  Parent,
  UpdateParentRequest,
} from './parents.models';

@Injectable({ providedIn: 'root' })
export class ParentsService {
  private readonly http = inject(HttpClient);
  private readonly api = `${environment.apiUrl}/parents`;

  list(): Observable<Parent[]> {
    return this.http.get<Parent[]>(this.api);
  }

  create(request: CreateParentRequest): Observable<Parent> {
    return this.http.post<Parent>(this.api, request);
  }

  update(id: string, request: UpdateParentRequest): Observable<void> {
    return this.http.put<void>(`${this.api}/${id}`, request);
  }

  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${this.api}/${id}`);
  }

  /** Sends the invitation again to someone who never set a password. */
  resendInvitation(id: string): Observable<void> {
    return this.http.post<void>(`${this.api}/${id}/resend-invitation`, {});
  }

  myProfile(): Observable<MyParentProfile> {
    return this.http.get<MyParentProfile>(`${this.api}/me`);
  }
}
