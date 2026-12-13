import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ServerWakeService } from '../../core/http/server-wake.service';
import { ServerWakeNoticeComponent } from './server-wake-notice.component';

/** הרצועה מופיעה רק בזמן שהשרת מתעורר, ומוקראת בנימוס לקוראי מסך. */
describe('ServerWakeNoticeComponent', () => {
  const waking = signal(false);

  beforeEach(() => {
    waking.set(false);
    TestBed.configureTestingModule({
      providers: [{ provide: ServerWakeService, useValue: { waking } }],
    });
  });

  it('מופיעה כשהשרת מתעורר ונעלמת כשהוא עונה', () => {
    const fixture = TestBed.createComponent(ServerWakeNoticeComponent);
    const notice = () => fixture.nativeElement.querySelector('.wake-notice') as HTMLElement | null;
    fixture.detectChanges();
    expect(notice()).toBeNull();

    waking.set(true);
    fixture.detectChanges();
    expect(notice()!.textContent).toContain('השרת מתעורר');
    expect(notice()!.getAttribute('role')).toBe('status');
    expect(notice()!.getAttribute('aria-live')).toBe('polite');

    waking.set(false);
    fixture.detectChanges();
    expect(notice()).toBeNull();
  });
});
