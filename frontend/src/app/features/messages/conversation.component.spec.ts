import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Mock, vi } from 'vitest';
import { ConversationComponent } from './conversation.component';
import { MessageAuthor, ThreadDetail } from './messages.models';

const thread = (extra: Partial<ThreadDetail> = {}): ThreadDetail => ({
  id: 't1',
  studentId: 's1',
  studentName: 'שרה',
  counterpartRole: MessageAuthor.Parent,
  counterpartName: 'אמא של שרה',
  subject: 'שיעורי בית',
  relatedNoteId: null,
  relatedNoteContent: null,
  isClosed: false,
  createdAt: '2026-12-01T10:00:00Z',
  messages: [
    { id: 'm1', senderRole: MessageAuthor.Parent, body: 'שלום', createdAt: '2026-12-01T10:00:00Z' },
    {
      id: 'm2',
      senderRole: MessageAuthor.Teacher,
      body: 'שלום וברכה',
      createdAt: '2026-12-01T11:00:00Z',
    },
  ],
  ...extra,
});

/** חלון השיחה: מי מול מי, איזו הודעה "שלי", ומה נשלח. */
describe('ConversationComponent', () => {
  let fixture: ComponentFixture<ConversationComponent>;
  let component: ConversationComponent;
  let el: HTMLElement;

  function create(me: MessageAuthor, extra: Partial<ThreadDetail> = {}, canClose = false) {
    fixture = TestBed.createComponent(ConversationComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('thread', thread(extra));
    fixture.componentRef.setInput('me', me);
    fixture.componentRef.setInput('canClose', canClose);
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  const withText = () =>
    el.querySelector('.conversation-with')!.textContent!.replace(/\s+/g, ' ').trim();

  describe('כותרת', () => {
    it('אצל המורה: שם ההורה, ובעניין איזו תלמידה', () => {
      create(MessageAuthor.Teacher);

      expect(el.querySelector('h2')!.textContent).toBe('שיעורי בית');
      expect(withText()).toBe('אמא של שרה · בעניין שרה');
    });

    it('אצל המורה מול התלמידה עצמה: בלי "בעניין"', () => {
      create(MessageAuthor.Teacher, {
        counterpartRole: MessageAuthor.Student,
        counterpartName: 'שרה',
      });

      expect(withText()).toBe('שרה');
    });

    it('אצל ההורה או התלמידה: "המורה"', () => {
      create(MessageAuthor.Parent);

      expect(withText()).toBe('המורה');
    });

    it('שיחה סגורה מסומנת כטופלה', () => {
      create(MessageAuthor.Parent, { isClosed: true });

      expect(withText()).toBe('המורה · טופל');
    });
  });

  it('הודעות של מי שצופה מסומנות כשלו', () => {
    create(MessageAuthor.Teacher);

    const bubbles = Array.from(el.querySelectorAll('.bubble'));
    expect(bubbles.map((b) => b.classList.contains('is-mine'))).toEqual([false, true]);
    expect(bubbles.map((b) => b.querySelector('.bubble-body')!.textContent)).toEqual([
      'שלום',
      'שלום וברכה',
    ]);
  });

  it('מציג את ההערה שהשיחה נפתחה בעקבותיה', () => {
    create(MessageAuthor.Parent, { relatedNoteContent: 'לא הכינה שיעורי בית' });

    expect(el.querySelector('.conversation-note p')!.textContent).toBe('לא הכינה שיעורי בית');
  });

  describe('שליחה', () => {
    let sent: Mock<(body: string) => void>;

    beforeEach(() => {
      create(MessageAuthor.Parent);
      sent = vi.fn<(body: string) => void>();
      component.send.subscribe(sent);
    });

    it('שולח את הטיוטה בלי רווחים מסביב', () => {
      component['draft'].set('  תודה רבה \n');
      component['submit']();

      expect(sent).toHaveBeenCalledWith('תודה רבה');
    });

    it('אינו שולח טיוטה ריקה', () => {
      component['draft'].set('   ');
      component['submit']();

      expect(sent).not.toHaveBeenCalled();
    });

    it('אינו שולח פעמיים בזמן שהשליחה הקודמת עוד בדרך', () => {
      fixture.componentRef.setInput('sending', true);
      component['draft'].set('תודה');
      component['submit']();

      expect(sent).not.toHaveBeenCalled();
    });

    it('הטיוטה נמחקת רק כשהמסך מודיע שהשליחה הצליחה', () => {
      component['draft'].set('תודה');
      component['submit']();
      expect(component['draft']()).toBe('תודה');

      component.clearDraft();
      expect(component['draft']()).toBe('');
    });
  });

  describe('סגירה', () => {
    it('אין כפתור סגירה למי שאינו המורה', () => {
      create(MessageAuthor.Parent);

      expect(el.querySelectorAll('p-button').length).toBe(2);
    });

    it.each([
      [false, true],
      [true, false],
    ])('המורה מחליפה את המצב (סגורה: %s, נשלח: %s)', (isClosed, expected) => {
      create(MessageAuthor.Teacher, { isClosed }, true);
      const toggled = vi.fn();
      component.toggleClosed.subscribe(toggled);

      const buttons = el.querySelectorAll('p-button');
      expect(buttons.length).toBe(3);
      (buttons[1].querySelector('button') as HTMLButtonElement).click();

      expect(toggled).toHaveBeenCalledWith(expected);
    });
  });

  it('כפתור החזרה מודיע למסך', () => {
    create(MessageAuthor.Parent);
    const back = vi.fn();
    component.back.subscribe(back);

    (el.querySelector('p-button button') as HTMLButtonElement).click();

    expect(back).toHaveBeenCalled();
  });
});
