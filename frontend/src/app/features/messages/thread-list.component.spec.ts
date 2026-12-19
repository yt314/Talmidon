import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { MessageAuthor, ThreadSummary } from './messages.models';
import { ThreadListComponent } from './thread-list.component';

const thread = (over: Partial<ThreadSummary> = {}): ThreadSummary => ({
  id: 't1',
  studentId: 's1',
  studentName: 'נועה',
  counterpartRole: MessageAuthor.Student,
  counterpartName: 'נועה',
  subject: 'שיעורי בית',
  lastMessagePreview: 'אפשר לשאול על תרגיל 3?',
  lastSenderRole: MessageAuthor.Student,
  lastMessageAt: '2026-03-10T10:00:00Z',
  hasUnread: false,
  isClosed: false,
  ...over,
});

/** רשימת השיחות, מהצד של המורה ומהצד של התלמידה או ההורה. */
describe('ThreadListComponent', () => {
  function render(
    threads: ThreadSummary[],
    perspective: 'teacher' | 'portal' = 'teacher',
    selectedId: string | null = null,
  ) {
    const fixture = TestBed.createComponent(ThreadListComponent);
    fixture.componentRef.setInput('threads', threads);
    fixture.componentRef.setInput('perspective', perspective);
    fixture.componentRef.setInput('selectedId', selectedId);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const rows = () => Array.from(el.querySelectorAll<HTMLButtonElement>('button.thread-row'));
    const text = (row: HTMLElement, selector: string) =>
      row.querySelector(selector)?.textContent?.trim() ?? null;
    return { fixture, rows, text };
  }

  it('שורה לכל שיחה, עם התצוגה המקדימה והשעה', () => {
    const { rows, text } = render([thread(), thread({ id: 't2' })]);

    expect(rows().length).toBe(2);
    expect(text(rows()[0], '.thread-row-preview')).toContain('אפשר לשאול על תרגיל 3?');
    // השעה מוצגת בשעון ישראל, אז הבדיקה היא על היום בלבד
    expect(text(rows()[0], '.thread-row-time')).toContain('10/03');
  });

  it('אצל המורה — הכותרת היא הצד השני, ומתחתיה הנושא', () => {
    const { rows, text } = render([thread()]);

    expect(text(rows()[0], '.thread-row-name')).toBe('נועה');
    expect(text(rows()[0], '.thread-row-context')).toBe('שיעורי בית');
  });

  it('אצל המורה, בשיחה עם הורה — שורת ההקשר אומרת על איזה ילד/ה מדובר', () => {
    const { rows, text } = render([
      thread({ counterpartRole: MessageAuthor.Parent, counterpartName: 'אבא של נועה' }),
    ]);

    expect(text(rows()[0], '.thread-row-name')).toBe('אבא של נועה');
    expect(text(rows()[0], '.thread-row-context')).toBe('בעניין נועה');
  });

  it('אצל התלמידה או ההורה — הכותרת היא "המורה", ומתחתיה הנושא', () => {
    const { rows, text } = render([thread()], 'portal');

    expect(text(rows()[0], '.thread-row-name')).toBe('המורה');
    expect(text(rows()[0], '.thread-row-context')).toBe('שיעורי בית');
  });

  it('בלי נושא — אין שורת הקשר ריקה', () => {
    const { rows } = render([thread({ subject: '' })], 'portal');

    expect(rows()[0].querySelector('.thread-row-context')).toBeNull();
  });

  it('אצל המורה — חץ "נכנסה" כשהצד השני כתב אחרון, ובלי חץ כשהמורה כתבה אחרונה', () => {
    const { rows } = render([
      thread({ id: 'in', lastSenderRole: MessageAuthor.Student }),
      thread({ id: 'out', lastSenderRole: MessageAuthor.Teacher }),
    ]);

    expect(rows()[0].querySelector('.pi-arrow-down-left')).not.toBeNull();
    expect(rows()[1].querySelector('.pi')).toBeNull();
  });

  it('אצל התלמידה או ההורה — סימן "תשובה" כשהמורה כתבה אחרונה, ובלי סימן אחרת', () => {
    const { rows } = render(
      [
        thread({ id: 'reply', lastSenderRole: MessageAuthor.Teacher }),
        thread({ id: 'mine', lastSenderRole: MessageAuthor.Student }),
      ],
      'portal',
    );

    expect(rows()[0].querySelector('.pi-reply')).not.toBeNull();
    expect(rows()[1].querySelector('.pi')).toBeNull();
  });

  it('שיחה שלא נקראה מסומנת בנקודה, ושיחה שטופלה — בתווית "טופל"', () => {
    const { rows } = render([
      thread({ id: 'new', hasUnread: true }),
      thread({ id: 'done', isClosed: true }),
    ]);

    expect(rows()[0].classList).toContain('is-unread');
    expect(rows()[0].querySelector('.thread-dot')?.getAttribute('aria-label')).toBe('חדש');
    expect(rows()[0].querySelector('.thread-row-closed')).toBeNull();

    expect(rows()[1].classList).not.toContain('is-unread');
    expect(rows()[1].querySelector('.thread-row-closed')?.textContent).toContain('טופל');
  });

  it('השיחה הפתוחה מסומנת כנבחרת', () => {
    const { rows } = render([thread({ id: 'a' }), thread({ id: 'b' })], 'teacher', 'b');

    expect(rows()[0].classList).not.toContain('is-selected');
    expect(rows()[1].classList).toContain('is-selected');
  });

  it('לחיצה על שורה מודיעה איזו שיחה נבחרה', () => {
    const second = thread({ id: 'b' });
    const { fixture, rows } = render([thread({ id: 'a' }), second]);
    const picked: ThreadSummary[] = [];
    fixture.componentInstance.threadSelected.subscribe((t) => picked.push(t));

    rows()[1].click();

    expect(picked).toEqual([second]);
  });
});
