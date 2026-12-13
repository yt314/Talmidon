import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Gender } from '../../../core/models/gender';
import { Parent } from '../../parents/parents.models';
import { ParentsService } from '../../parents/parents.service';
import { StudentDetail } from '../students.models';
import { StudentsService } from '../students.service';
import { StudentDetailComponent } from './student-detail.component';

const student = (extra: Partial<StudentDetail> = {}): StudentDetail => ({
  id: 's1',
  fullName: 'נועה כהן',
  gender: Gender.Female,
  gradeLevel: "ה'",
  birthDate: '2015-03-20',
  generalInfo: null,
  defaultPricePerLesson: 150,
  defaultDurationMinutes: 45,
  isActive: true,
  hasLogin: false,
  parents: [{ id: 'p1', fullName: 'רחל כהן', email: 'rachel@example.com', phone: '050-1234567' }],
  ...extra,
});

const parent = (id: string, fullName: string): Parent => ({ id, fullName }) as Parent;

/** כרטיס התלמידה אצל המורה: עריכת פרטים, קישור הורים, פנייה אליהם ומחיקה. */
describe('StudentDetailComponent', () => {
  let students: Record<
    'getById' | 'update' | 'delete' | 'linkParent' | 'unlinkParent',
    ReturnType<typeof vi.fn>
  >;
  let messages: { add: ReturnType<typeof vi.fn> };
  let confirmed: Confirmation | undefined;
  let navigate: ReturnType<typeof vi.fn>;
  let component: StudentDetailComponent;

  beforeEach(() => {
    students = {
      getById: vi.fn(() => of(student())),
      update: vi.fn(() => of(undefined)),
      delete: vi.fn(() => of(undefined)),
      linkParent: vi.fn(() => of(undefined)),
      unlinkParent: vi.fn(() => of(undefined)),
    };
    messages = { add: vi.fn() };
    navigate = vi.fn(() => Promise.resolve(true));
    confirmed = undefined;

    TestBed.configureTestingModule({
      imports: [StudentDetailComponent],
      providers: [
        { provide: StudentsService, useValue: students },
        {
          provide: ParentsService,
          useValue: { list: () => of([parent('p1', 'רחל כהן'), parent('p2', 'דוד לוי')]) },
        },
        { provide: MessageService, useValue: messages },
        {
          provide: ConfirmationService,
          useValue: { confirm: (c: Confirmation) => (confirmed = c) },
        },
        { provide: Router, useValue: { navigate } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 's1' }) } },
        },
      ],
    });
    component = TestBed.createComponent(StudentDetailComponent).componentInstance;
    component.ngOnInit();
  });

  afterEach(() => vi.restoreAllMocks());

  it('טוען את התלמידה לפי הכתובת', () => {
    expect(students.getById).toHaveBeenCalledWith('s1');
    expect(component['student']()!.fullName).toBe('נועה כהן');
    expect(component['loading']()).toBe(false);
  });

  it('תלמידה שלא נמצאה — מסך ריק ולא טעינה אינסופית', () => {
    students.getById.mockReturnValue(throwError(() => new Error('404')));
    component.ngOnInit();

    expect(component['student']()).toBeNull();
    expect(component['loading']()).toBe(false);
  });

  it('רשימת הורים שלא נטענה — הודעה, במקום שקישור הורה ייעלם בשקט', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [StudentDetailComponent],
      providers: [
        { provide: StudentsService, useValue: students },
        { provide: ParentsService, useValue: { list: () => throwError(() => new Error('x')) } },
        { provide: MessageService, useValue: messages },
        {
          provide: ConfirmationService,
          useValue: { confirm: (c: Confirmation) => (confirmed = c) },
        },
        { provide: Router, useValue: { navigate } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 's1' }) } },
        },
      ],
    });
    TestBed.createComponent(StudentDetailComponent).componentInstance.ngOnInit();

    expect(messages.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error', detail: 'רשימת ההורים לקישור לא נטענה.' }),
    );
  });

  it('לקישור מוצעים רק הורים שעוד לא קשורים אליה', () => {
    expect(component['availableParents']().map((p) => p.id)).toEqual(['p2']);
  });

  describe('עריכה', () => {
    it('הטופס נפתח עם הפרטים הקיימים', () => {
      component.openEditDialog();

      expect(component['showEditDialog']()).toBe(true);
      expect(component['editForm'].getRawValue()).toMatchObject({
        fullName: 'נועה כהן',
        gradeLevel: "ה'",
        defaultPricePerLesson: 150,
        isActive: true,
      });
      expect(component['editForm'].getRawValue().birthDate).toBeInstanceOf(Date);
    });

    it('שמירה שולחת תאריך בלבד, ושדות ריקים כ-null', () => {
      component.openEditDialog();
      component['editForm'].patchValue({
        gradeLevel: '',
        birthDate: new Date(2015, 2, 20),
        generalInfo: '',
      });

      component.saveEdit();

      expect(students.update).toHaveBeenCalledWith(
        's1',
        expect.objectContaining({
          fullName: 'נועה כהן',
          gradeLevel: null,
          birthDate: '2015-03-20',
          generalInfo: null,
        }),
      );
      expect(component['showEditDialog']()).toBe(false);
      expect(messages.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
      expect(students.getById).toHaveBeenCalledTimes(2);
    });

    it('טופס לא תקין לא נשלח, והשגיאות מוצגות', () => {
      component.openEditDialog();
      component['editForm'].patchValue({ fullName: '' });

      component.saveEdit();

      expect(students.update).not.toHaveBeenCalled();
      expect(component['editForm'].controls.fullName.touched).toBe(true);
    });

    it('שמירה שנכשלה משאירה את הטופס פתוח עם הודעה', () => {
      students.update.mockReturnValue(throwError(() => ({ error: { message: 'השם ארוך מדי' } })));
      component.openEditDialog();

      component.saveEdit();

      expect(component['showEditDialog']()).toBe(true);
      expect(component['saving']()).toBe(false);
      expect(messages.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
    });
  });

  describe('הורים', () => {
    it('קישור הורה שנבחר, ורענון', () => {
      component['selectedParentToLink'].set('p2');

      component.linkSelectedParent();

      expect(students.linkParent).toHaveBeenCalledWith('s1', 'p2');
      expect(component['selectedParentToLink']()).toBeNull();
      expect(component['linkingParentId']()).toBeNull();
      expect(students.getById).toHaveBeenCalledTimes(2);
    });

    it('בלי הורה נבחר — כלום', () => {
      component.linkSelectedParent();
      expect(students.linkParent).not.toHaveBeenCalled();
    });

    it('קישור שנכשל מודיע ומשחרר את הכפתור', () => {
      students.linkParent.mockReturnValue(throwError(() => new Error('x')));
      component['selectedParentToLink'].set('p2');

      component.linkSelectedParent();

      expect(component['linkingParentId']()).toBeNull();
      expect(messages.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
    });

    it('ביטול קישור, וכישלון בו מודיע', () => {
      component.unlinkParent('p1');
      expect(students.unlinkParent).toHaveBeenCalledWith('s1', 'p1');

      students.unlinkParent.mockReturnValue(throwError(() => new Error('x')));
      component.unlinkParent('p1');
      expect(messages.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
    });

    it('וואטסאפ להורה נפתח עם המספר הבינלאומי והודעת פתיחה בשם התלמידה', () => {
      const open = vi.spyOn(window, 'open').mockReturnValue(null);

      component.openWhatsapp(component['student']()!.parents[0]);

      const [url] = open.mock.calls[0] as [string];
      expect(url).toMatch(/^https:\/\/wa\.me\/972501234567\?text=/);
      expect(decodeURIComponent(url)).toContain('אני המורה של נועה כהן');
    });

    it('מייל להורה נפתח עם נושא שמזכיר את התלמידה', () => {
      const open = vi.spyOn(window, 'open').mockReturnValue(null);

      component.openParentEmail(component['student']()!.parents[0]);

      const [url] = open.mock.calls[0] as [string];
      expect(url).toMatch(/^mailto:rachel@example\.com\?/);
      expect(decodeURIComponent(url)).toContain('בנוגע לנועה כהן');
    });

    it('הורה בלי טלפון — לא נפתח דבר', () => {
      const open = vi.spyOn(window, 'open').mockReturnValue(null);

      component.openWhatsapp({ id: 'p3', fullName: 'אבא', email: 'a@example.com', phone: null });

      expect(open).not.toHaveBeenCalled();
    });
  });

  it('קביעת שיעור פותחת את היומן עם התלמידה בחורה', () => {
    component.scheduleLesson();
    expect(navigate).toHaveBeenCalledWith(['/app/lessons'], { queryParams: { studentId: 's1' } });
  });

  describe('מחיקה', () => {
    it('רק אחרי אישור, ואז חזרה לרשימה', () => {
      component.confirmDelete();
      expect(students.delete).not.toHaveBeenCalled();

      confirmed!.accept!();

      expect(students.delete).toHaveBeenCalledWith('s1');
      expect(navigate).toHaveBeenCalledWith(['/app/students']);
    });

    it('מחיקה שנכשלה נשארת במסך עם הודעה', () => {
      students.delete.mockReturnValue(throwError(() => new Error('x')));
      component.confirmDelete();

      confirmed!.accept!();

      expect(navigate).not.toHaveBeenCalled();
      expect(messages.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
    });
  });
});
