import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../core/auth/auth.service';
import { ParentPortalService } from '../parent-portal/parent-portal.service';
import { MessageAuthor, ThreadDetail, ThreadSummary } from './messages.models';
import { MessagesService } from './messages.service';
import { PortalMessagesComponent } from './portal-messages.component';

const row = (id: string, extra: Partial<ThreadSummary> = {}): ThreadSummary => ({
  id,
  studentId: 's1',
  studentName: 'נועה',
  counterpartRole: MessageAuthor.Teacher,
  counterpartName: 'המורה',
  subject: 'נושא',
  lastMessagePreview: '',
  lastSenderRole: MessageAuthor.Teacher,
  lastMessageAt: '2026-03-01T10:00:00Z',
  hasUnread: true,
  isClosed: false,
  ...extra,
});
const detail = (id: string, extra: Partial<ThreadDetail> = {}): ThreadDetail =>
  ({ ...row(id), messages: [], ...extra }) as unknown as ThreadDetail;

/**
 * תיבת ההודעות של התלמידה ושל ההורה. ההבדל ביניהן הוא בפנייה חדשה: הורה בוחר באיזה
 * ילד מדובר, ותלמידה פונה בעניין עצמה.
 */
describe('PortalMessagesComponent', () => {
  let service: Record<
    'myThreads' | 'myThread' | 'myReply' | 'startMyThread',
    ReturnType<typeof vi.fn>
  >;
  let toast: { add: ReturnType<typeof vi.fn> };
  let children: { id: string; fullName: string }[];
  let childrenFail: boolean;

  function create(
    role: 'Parent' | 'Student',
    queryParams: Record<string, string> = {},
  ): PortalMessagesComponent {
    TestBed.configureTestingModule({
      imports: [PortalMessagesComponent],
      providers: [
        { provide: MessagesService, useValue: service },
        { provide: MessageService, useValue: toast },
        { provide: AuthService, useValue: { hasRole: (r: string) => r === role } },
        {
          provide: ParentPortalService,
          useValue: {
            myChildren: vi.fn(() =>
              childrenFail ? throwError(() => new Error('x')) : of(children),
            ),
          },
        },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } },
        },
      ],
    });
    const component = TestBed.createComponent(PortalMessagesComponent).componentInstance;
    component.ngOnInit();
    return component;
  }

  beforeEach(() => {
    children = [
      { id: 's1', fullName: 'נועה' },
      { id: 's2', fullName: 'איתי' },
    ];
    childrenFail = false;
    toast = { add: vi.fn() };
    service = {
      myThreads: vi.fn(() => of([row('a'), row('b')])),
      myThread: vi.fn((id: string) => of(detail(id))),
      myReply: vi.fn(() =>
        of({
          id: 'm',
          senderRole: MessageAuthor.Parent,
          body: 'תודה',
          createdAt: '2026-03-02T10:00:00Z',
        }),
      ),
      startMyThread: vi.fn(() => of(detail('new'))),
    };
  });

  it('טוען את השיחות', () => {
    const component = create('Student');
    expect(component['threads']().map((t) => t.id)).toEqual(['a', 'b']);
    expect(component['loading']()).toBe(false);
  });

  it('פתיחת שיחה מסמנת אותה כנקראה', () => {
    const component = create('Student');

    component['open'](row('b'));

    expect(component['selected']()!.id).toBe('b');
    expect(component['threads']().find((t) => t.id === 'b')!.hasUnread).toBe(false);
  });

  it('שיחה שלא נפתחה — הודעה, והתיבה נשארת', () => {
    service.myThread.mockReturnValue(throwError(() => new Error('x')));
    const component = create('Student');

    component['open'](row('a'));

    expect(component['selected']()).toBeNull();
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
  });

  it('תשובה נוספת לשיחה, פותחת אותה מחדש, ומעלה אותה לראש התיבה', () => {
    service.myThread.mockReturnValue(of(detail('b', { isClosed: true })));
    const component = create('Parent');
    component['open'](row('b'));

    component['send']('תודה');

    expect(service.myReply).toHaveBeenCalledWith('b', 'תודה');
    expect(component['selected']()!.isClosed).toBe(false);
    expect(component['selected']()!.messages.map((m) => m.body)).toEqual(['תודה']);
    expect(component['threads']()[0]).toMatchObject({ id: 'b', lastMessagePreview: 'תודה' });
    expect(component['sending']()).toBe(false);
  });

  it('תשובה שלא נשלחה — הודעה, והכפתור משתחרר', () => {
    service.myReply.mockReturnValue(throwError(() => new Error('x')));
    const component = create('Student');
    component['open'](row('a'));

    component['send']('שלום');

    expect(component['sending']()).toBe(false);
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
  });

  it('בלי שיחה פתוחה, שליחה לא עושה דבר', () => {
    const component = create('Student');
    component['send']('שלום');
    expect(service.myReply).not.toHaveBeenCalled();
  });

  describe('פנייה חדשה', () => {
    it('תלמידה צריכה רק נושא ותוכן', () => {
      const component = create('Student');
      component['subject'].set('שאלה על שיעורי בית');
      expect(component['canSend']()).toBe(false);

      component['body'].set('לא הבנתי את תרגיל 3');
      expect(component['canSend']()).toBe(true);

      component['startThread']();

      expect(service.startMyThread).toHaveBeenCalledWith({
        studentId: null,
        relatedNoteId: null,
        subject: 'שאלה על שיעורי בית',
        body: 'לא הבנתי את תרגיל 3',
      });
      expect(component['selected']()!.id).toBe('new');
      expect(component['composeOpen']()).toBe(false);
      expect(component['subject']()).toBe('');
      expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
    });

    it('הורה לכמה ילדים חייב לבחור באיזה ילד מדובר', () => {
      const component = create('Parent');
      component['subject'].set('נושא');
      component['body'].set('תוכן');
      expect(component['canSend']()).toBe(false);

      component['childId'].set('s2');

      expect(component['canSend']()).toBe(true);
    });

    it('רשימת ילדים שלא נטענה — הודעה, במקום כפתור שליחה כבוי בלי הסבר', () => {
      childrenFail = true;
      create('Parent');
      expect(toast.add).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'error',
          detail: expect.stringContaining('רשימת הילדים לא נטענה'),
        }),
      );
    });

    it('הורה לילד יחיד — הילד נבחר מעצמו', () => {
      children = [{ id: 's1', fullName: 'נועה' }];
      const component = create('Parent');
      expect(component['childId']()).toBe('s1');
    });

    it('נושא או תוכן של רווחים בלבד אינם נשלחים', () => {
      const component = create('Student');
      component['subject'].set('   ');
      component['body'].set('תוכן');

      component['startThread']();

      expect(service.startMyThread).not.toHaveBeenCalled();
    });

    it('פנייה שנכשלה נשארת פתוחה עם התוכן', () => {
      service.startMyThread.mockReturnValue(throwError(() => new Error('x')));
      const component = create('Student');
      component['composeOpen'].set(true);
      component['subject'].set('נושא');
      component['body'].set('תוכן');

      component['startThread']();

      expect(component['composeOpen']()).toBe(true);
      expect(component['body']()).toBe('תוכן');
      expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
    });

    it('"השב" על הערה פותח פנייה על ההערה, ובילד שלה, בלי לשאול שוב', () => {
      const component = create('Parent', {
        noteId: 'n1',
        subject: 'תגובה: שיעורי בית',
        studentId: 's2',
      });

      expect(component['composeOpen']()).toBe(true);
      expect(component['subject']()).toBe('תגובה: שיעורי בית');
      expect(component['childId']()).toBe('s2');

      component['body'].set('ראינו, תודה');
      component['startThread']();

      expect(service.startMyThread).toHaveBeenCalledWith(
        expect.objectContaining({
          studentId: 's2',
          relatedNoteId: 'n1',
        }),
      );
      expect(component['noteId']()).toBeNull();
    });
  });
});
