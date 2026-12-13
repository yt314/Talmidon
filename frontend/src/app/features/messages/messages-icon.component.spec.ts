import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MessagesIconComponent } from './messages-icon.component';
import { MessagesService } from './messages.service';

/** המעטפה בסרגל העליון: מונה ההודעות שלא נקראו, של המורה או של הפורטל. */
describe('MessagesIconComponent', () => {
  let service: Record<'teacherUnreadCount' | 'myUnreadCount', ReturnType<typeof vi.fn>>;
  let navigateByUrl: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<MessagesIconComponent>;

  function start(mode: 'teacher' | 'portal'): MessagesIconComponent {
    fixture = TestBed.createComponent(MessagesIconComponent);
    fixture.componentRef.setInput('mode', mode);
    fixture.componentRef.setInput(
      'link',
      mode === 'teacher' ? '/app/messages' : '/portal/messages',
    );
    fixture.detectChanges();
    vi.advanceTimersByTime(0);
    return fixture.componentInstance;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    service = {
      teacherUnreadCount: vi.fn(() => of({ count: 3 })),
      myUnreadCount: vi.fn(() => of({ count: 1 })),
    };
    navigateByUrl = vi.fn(() => Promise.resolve(true));
    TestBed.configureTestingModule({
      imports: [MessagesIconComponent],
      providers: [
        { provide: MessagesService, useValue: service },
        { provide: Router, useValue: { navigateByUrl } },
      ],
    });
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('המורה רואה את המונה של התיבה שלה, והפורטל את שלו', () => {
    expect(start('teacher')['unread']()).toBe(3);
    expect(service.myUnreadCount).not.toHaveBeenCalled();

    fixture.destroy();
    expect(start('portal')['unread']()).toBe(1);
  });

  it('המונה מתרענן פעם בדקה', () => {
    const component = start('teacher');
    service.teacherUnreadCount.mockReturnValue(of({ count: 4 }));

    vi.advanceTimersByTime(60_000);

    expect(component['unread']()).toBe(4);
  });

  it('תקלה בספירה לא עוצרת את הרענון הבא', () => {
    service.teacherUnreadCount.mockReturnValueOnce(throwError(() => new Error('x')));
    const component = start('teacher');
    expect(component['unread']()).toBe(0);

    vi.advanceTimersByTime(60_000);

    expect(component['unread']()).toBe(3);
  });

  it('לחיצה מובילה לתיבה', () => {
    const component = start('portal');
    component['go']();
    expect(navigateByUrl).toHaveBeenCalledWith('/portal/messages');
  });
});
