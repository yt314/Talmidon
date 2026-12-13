import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppNotification, NotificationType } from '../notifications.models';
import { NotificationsService } from '../notifications.service';
import { NotificationsBellComponent } from './notifications-bell.component';

const notification = (id: string, extra: Partial<AppNotification> = {}): AppNotification => ({
  id,
  type: NotificationType.LessonRequest,
  title: 'בקשת שיעור',
  message: 'נועה ביקשה שיעור',
  linkPath: '/app/lessons',
  isRead: false,
  createdAt: '2026-03-01T10:00:00Z',
  ...extra,
});

/**
 * הפעמון בסרגל העליון: מונה שמתרענן רק כשמסתכלים על הלשונית, רשימה שנטענת בפתיחה,
 * ולחיצה על התראה שמסמנת אותה כנקראה ומובילה למקום שלה.
 */
describe('NotificationsBellComponent', () => {
  let service: Record<
    'list' | 'unreadCount' | 'markRead' | 'markAllRead',
    ReturnType<typeof vi.fn>
  >;
  let navigateByUrl: ReturnType<typeof vi.fn>;
  let visibility: DocumentVisibilityState;
  let fixture: ComponentFixture<NotificationsBellComponent>;
  let component: NotificationsBellComponent;

  beforeEach(() => {
    vi.useFakeTimers();
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    service = {
      list: vi.fn(() => of([notification('n1'), notification('n2', { linkPath: null })])),
      unreadCount: vi.fn(() => of({ count: 2 })),
      markRead: vi.fn(() => of(undefined)),
      markAllRead: vi.fn(() => of(undefined)),
    };
    navigateByUrl = vi.fn(() => Promise.resolve(true));
    TestBed.configureTestingModule({
      imports: [NotificationsBellComponent],
      providers: [
        { provide: NotificationsService, useValue: service },
        { provide: Router, useValue: { navigateByUrl } },
      ],
    });
    fixture = TestBed.createComponent(NotificationsBellComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** הרענון הראשון יוצא בטיימר של 0 — מיד, אבל לא באותו קריאה. */
  const start = () => {
    fixture.detectChanges();
    vi.advanceTimersByTime(0);
  };
  const panel = () => component['panel']();

  it('המונה נטען מיד, ומתרענן פעם בדקה', () => {
    start();
    expect(component['unreadCount']()).toBe(2);

    service.unreadCount.mockReturnValue(of({ count: 5 }));
    vi.advanceTimersByTime(60_000);

    expect(component['unreadCount']()).toBe(5);
    expect(service.unreadCount).toHaveBeenCalledTimes(2);
  });

  it('בלשונית מוסתרת המונה אינו מתרענן, וחוזר להתרענן מיד כשחוזרים אליה', () => {
    start();
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));

    vi.advanceTimersByTime(5 * 60_000);
    expect(service.unreadCount).toHaveBeenCalledTimes(1);

    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(0);
    expect(service.unreadCount).toHaveBeenCalledTimes(2);
  });

  it('תקלה בספירה לא עוצרת את הרענון הבא', () => {
    service.unreadCount.mockReturnValueOnce(throwError(() => new Error('x')));
    start();
    expect(component['unreadCount']()).toBe(0);

    vi.advanceTimersByTime(60_000);

    expect(component['unreadCount']()).toBe(2);
  });

  it('פתיחת הפעמון טוענת את הרשימה העדכנית', () => {
    start();
    const toggle = vi.spyOn(panel(), 'toggle').mockImplementation(() => undefined);
    const click = new MouseEvent('click');

    component.toggle(click);

    expect(service.list).toHaveBeenCalledTimes(1);
    expect(component['notifications']().map((n) => n.id)).toEqual(['n1', 'n2']);
    expect(component['loading']()).toBe(false);
    expect(toggle).toHaveBeenCalledWith(click);
  });

  it('רשימה שלא נטענה לא משאירה את הפעמון בטעינה', () => {
    service.list.mockReturnValue(throwError(() => new Error('x')));
    start();
    vi.spyOn(panel(), 'toggle').mockImplementation(() => undefined);

    component.toggle(new MouseEvent('click'));

    expect(component['loading']()).toBe(false);
  });

  it('לחיצה על התראה מסמנת אותה כנקראה, סוגרת ומובילה לקישור שלה', () => {
    start();
    vi.spyOn(panel(), 'toggle').mockImplementation(() => undefined);
    const hide = vi.spyOn(panel(), 'hide').mockImplementation(() => undefined);
    component.toggle(new MouseEvent('click'));
    service.unreadCount.mockReturnValue(of({ count: 1 }));

    component.open(notification('n1'));

    expect(service.markRead).toHaveBeenCalledWith('n1');
    expect(component['notifications']().map((n) => n.isRead)).toEqual([true, false]);
    expect(component['unreadCount']()).toBe(1);
    expect(hide).toHaveBeenCalled();
    expect(navigateByUrl).toHaveBeenCalledWith('/app/lessons');
  });

  it('סימון כנקראה שנכשל משאיר את ההתראה לא נקראה, כמו בשרת, ועדיין מוביל לקישור', () => {
    service.markRead.mockReturnValue(throwError(() => new Error('x')));
    start();
    vi.spyOn(panel(), 'toggle').mockImplementation(() => undefined);
    vi.spyOn(panel(), 'hide').mockImplementation(() => undefined);
    component.toggle(new MouseEvent('click'));

    component.open(notification('n1'));

    expect(component['notifications']()[0].isRead).toBe(false);
    expect(navigateByUrl).toHaveBeenCalledWith('/app/lessons');
  });

  it('"סמן הכל כנקרא" שנכשל לא מאפס את המונה', () => {
    service.markAllRead.mockReturnValue(throwError(() => new Error('x')));
    start();

    component.markAllRead();

    expect(component['unreadCount']()).toBe(2);
  });

  it('התראה בלי קישור רק מסומנת ונסגרת', () => {
    start();
    vi.spyOn(panel(), 'hide').mockImplementation(() => undefined);

    component.open(notification('n2', { linkPath: null }));

    expect(service.markRead).toHaveBeenCalledWith('n2');
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('"סמן הכל כנקרא" מאפס את המונה ומסמן את כל הרשימה', () => {
    start();
    vi.spyOn(panel(), 'toggle').mockImplementation(() => undefined);
    component.toggle(new MouseEvent('click'));

    component.markAllRead();

    expect(service.markAllRead).toHaveBeenCalled();
    expect(component['unreadCount']()).toBe(0);
    expect(component['notifications']().every((n) => n.isRead)).toBe(true);
  });

  it('סוג התראה שהגרסה הזו לא מכירה מקבל פעמון, ולא class ריק', () => {
    expect(component['icon'](NotificationType.Message)).toBe('pi pi-comments');
    expect(component['icon'](99 as NotificationType)).toBe('pi pi-bell');
  });
});
