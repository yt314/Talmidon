import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { MessageService } from 'primeng/api';
import { NEVER, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Gender } from '../../../core/models/gender';
import { ContactRequestStatus } from '../../contact-requests/contact-requests.models';
import { ContactRequestsService } from '../../contact-requests/contact-requests.service';
import { Parent } from '../../parents/parents.models';
import { ParentsService } from '../../parents/parents.service';
import { StudentListItem } from '../students.models';
import { StudentsService } from '../students.service';
import { StudentsListComponent } from './students-list.component';

const contact = {
  id: 'c1',
  fullName: 'רחל לוי',
  phone: '0501234567',
  email: 'rachel@example.com',
  subject: null,
  message: 'שלום',
  status: ContactRequestStatus.New,
  createdAt: '2026-03-10T10:00:00Z',
};

/**
 * המסלול העדין במסך: פנייה → טופס הורה ממולא → ההורה החדש מקושר אוטומטית לטופס
 * התלמידה → אחרי השמירה הפנייה מסומנת "טופלה".
 */
describe('StudentsListComponent', () => {
  let students: Record<'list' | 'create' | 'resendInvitation', ReturnType<typeof vi.fn>>;
  let parents: Record<'list' | 'create' | 'update' | 'resendInvitation', ReturnType<typeof vi.fn>>;
  let contacts: Record<'get' | 'updateStatus', ReturnType<typeof vi.fn>>;
  let navigate: ReturnType<typeof vi.fn>;
  let toast: ReturnType<typeof vi.spyOn>;

  function create(queryParams: Record<string, string> = {}): StudentsListComponent {
    TestBed.configureTestingModule({
      imports: [StudentsListComponent],
      providers: [
        MessageService,
        { provide: StudentsService, useValue: students },
        { provide: ParentsService, useValue: parents },
        { provide: ContactRequestsService, useValue: contacts },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } },
        },
        { provide: Router, useValue: { navigate } },
      ],
    });
    toast = vi.spyOn(TestBed.inject(MessageService), 'add');
    const component = TestBed.createComponent(StudentsListComponent).componentInstance;
    component.ngOnInit();
    return component;
  }

  beforeEach(() => {
    students = {
      list: vi.fn(() => of([])),
      create: vi.fn(() => of({})),
      resendInvitation: vi.fn(() => of(undefined)),
    };
    parents = {
      list: vi.fn(() => of([])),
      create: vi.fn(() => of({ id: 'p-new', fullName: 'רחל לוי', email: 'rachel@example.com' })),
      update: vi.fn(() => of(undefined)),
      resendInvitation: vi.fn(() => of(undefined)),
    };
    contacts = { get: vi.fn(() => of(contact)), updateStatus: vi.fn(() => of(undefined)) };
    navigate = vi.fn(() => Promise.resolve(true));
  });

  afterEach(() => vi.restoreAllMocks());

  it('מפנייה: טופס ההורה נפתח עם הפרטים שכבר הוקלדו', () => {
    const component = create({ fromContact: 'c1' });

    expect(component['showParentDialog']()).toBe(true);
    expect(component['showStudentDialog']()).toBe(false);
    expect(component['parentForm'].getRawValue()).toMatchObject({
      fullName: 'רחל לוי',
      email: 'rachel@example.com',
      phone: '0501234567',
    });
  });

  it('ההורה שנוצר מקושר לטופס התלמידה, שנפתח מיד', () => {
    const component = create({ fromContact: 'c1' });
    component['parentForm'].patchValue({ gender: Gender.Female });

    component.saveParent();

    expect(component['studentForm'].controls.parentIds.value).toEqual(['p-new']);
    expect(component['showStudentDialog']()).toBe(true);
  });

  it('אחרי שמירת התלמידה הפנייה מסומנת "טופלה"', () => {
    const component = create({ fromContact: 'c1' });
    component['studentForm'].patchValue({
      fullName: 'נועה לוי',
      gender: Gender.Female,
      birthDate: new Date(2015, 4, 3),
    });

    component.saveStudent();

    expect(students.create).toHaveBeenCalledWith(
      expect.objectContaining({
        fullName: 'נועה לוי',
        birthDate: '2015-05-03',
        gradeLevel: null,
        loginEmail: null,
      }),
    );
    expect(contacts.updateStatus).toHaveBeenCalledWith('c1', ContactRequestStatus.Handled);
  });

  it('פנייה שנמחקה בינתיים — נפתח טופס תלמידה רגיל', () => {
    contacts.get = vi.fn(() => throwError(() => new Error('404')));
    const component = create({ fromContact: 'gone' });

    expect(component['showStudentDialog']()).toBe(true);
    expect(component['showParentDialog']()).toBe(false);
  });

  it('בלי פנייה, הוספת תלמידה רגילה לא נוגעת בפניות', () => {
    const component = create();
    component.openStudentDialog();
    component['studentForm'].patchValue({ fullName: 'דנה', gender: Gender.Female });

    component.saveStudent();

    expect(students.create).toHaveBeenCalled();
    expect(contacts.updateStatus).not.toHaveBeenCalled();
  });

  describe('המשך המסלול מפנייה', () => {
    it('ויתור על טופס ההורה פותח את טופס התלמידה, ולא משאיר מסך ריק', () => {
      const component = create({ fromContact: 'c1' });
      component['showParentDialog'].set(false);

      component['onParentDialogHidden']();

      expect(component['showStudentDialog']()).toBe(true);
    });

    it('בלי פנייה, סגירת טופס ההורה אינה פותחת דבר', () => {
      const component = create();
      component['onParentDialogHidden']();
      expect(component['showStudentDialog']()).toBe(false);
    });

    it('אחרי השמירה הכתובת מתנקה מהפנייה, כדי שרענון לא יתחיל את המסלול מחדש', () => {
      const component = create({ fromContact: 'c1' });
      component['studentForm'].patchValue({ fullName: 'נועה לוי', gender: Gender.Female });

      component.saveStudent();

      expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: {} }));
      expect(component['fromContact']()).toBeNull();
    });

    it('פנייה שכבר טופלה אינה מסומנת שוב', () => {
      contacts.get = vi.fn(() => of({ ...contact, status: ContactRequestStatus.Handled }));
      const component = create({ fromContact: 'c1' });
      component['studentForm'].patchValue({ fullName: 'נועה לוי', gender: Gender.Female });

      component.saveStudent();

      expect(contacts.updateStatus).not.toHaveBeenCalled();
    });

    it('סימון הפנייה שנכשל לא מטריד — התלמידה כבר נוספה', () => {
      contacts.updateStatus = vi.fn(() => throwError(() => new Error('x')));
      const component = create({ fromContact: 'c1' });
      component['studentForm'].patchValue({ fullName: 'נועה לוי', gender: Gender.Female });

      component.saveStudent();

      expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
    });
  });

  describe('"שדה חובה" לפני שהוקלדה אות', () => {
    it('המיקוד הראשון בשם ההורה מנקה את הסימון שמלכודת המיקוד השאירה, פעם אחת בלבד', () => {
      const component = create();
      component.openParentDialogForStudent();
      component['onParentDialogShown']();
      component['parentForm'].controls.email.markAsTouched();
      component['studentForm'].controls.fullName.markAsTouched();

      component['onParentNameFocused']();
      expect(component['parentForm'].touched).toBe(false);
      expect(component['studentForm'].touched).toBe(false);

      component['parentForm'].controls.email.markAsTouched();
      component['onParentNameFocused']();
      expect(component['parentForm'].controls.email.touched).toBe(true);
    });
  });

  describe('הורים', () => {
    const parent = (id: string, fullName: string): Parent => ({
      id,
      fullName,
      gender: Gender.Female,
      email: `${id}@example.com`,
      phone: null,
      studentCount: 1,
      accountActivated: false,
    });

    it('הורה מהלשונית "הורים" לא פותח טופס תלמידה, ונכנס לרשימה לפי הא״ב', () => {
      parents.list = vi.fn(() => of([parent('p1', 'אביבה'), parent('p2', 'תמר')]));
      parents.create = vi.fn(() => of(parent('p3', 'מרים')));
      const component = create();
      // הרענון מהשרת עוד לא חזר: ההורה צריך להופיע ברשימה כבר עכשיו
      parents.list.mockReturnValue(NEVER);
      component.openParentDialog();
      component['parentForm'].patchValue({
        fullName: 'מרים',
        gender: Gender.Female,
        email: 'p3@example.com',
      });

      component.saveParent();

      expect(parents.create).toHaveBeenCalledWith({
        fullName: 'מרים',
        gender: Gender.Female,
        email: 'p3@example.com',
        phone: null,
      });
      expect(component['showStudentDialog']()).toBe(false);
      expect(component['parents']().map((p) => p.fullName)).toEqual(['אביבה', 'מרים', 'תמר']);
    });

    it('הורה חדש מתוך טופס התלמידה מצטרף להורים שכבר נבחרו', () => {
      const component = create();
      component.openStudentDialog();
      component['studentForm'].controls.parentIds.setValue(['p1']);
      component.openParentDialogForStudent();
      component['parentForm'].patchValue({
        fullName: 'רחל',
        gender: Gender.Female,
        email: 'r@example.com',
      });

      component.saveParent();

      expect(component['studentForm'].controls.parentIds.value).toEqual(['p1', 'p-new']);
    });

    it('טופס הורה לא תקין אינו נשלח; כישלון בשמירה משחרר את הכפתור', () => {
      const component = create();
      component.openParentDialog();
      component.saveParent();
      expect(parents.create).not.toHaveBeenCalled();
      expect(component['parentForm'].controls.email.touched).toBe(true);

      parents.create = vi.fn(() => throwError(() => ({ error: { message: 'המייל כבר רשום' } })));
      component['parentForm'].patchValue({
        fullName: 'רחל',
        gender: Gender.Female,
        email: 'r@example.com',
      });
      component.saveParent();
      expect(component['savingParent']()).toBe(false);
      expect(component['showParentDialog']()).toBe(true);
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ severity: 'error', detail: 'המייל כבר רשום' }),
      );
    });

    it('עריכת הורה: הטופס נפתח עם הפרטים, וטלפון ריק נשמר כ-null', () => {
      const component = create();
      component.openEditParentDialog({ ...parent('p1', 'אביבה'), phone: '050-1111111' });
      expect(component['editParentForm'].getRawValue()).toEqual({
        fullName: 'אביבה',
        gender: Gender.Female,
        phone: '050-1111111',
      });

      component['editParentForm'].patchValue({ phone: '' });
      component.saveEditParent();

      expect(parents.update).toHaveBeenCalledWith('p1', {
        fullName: 'אביבה',
        gender: Gender.Female,
        phone: null,
      });
      expect(component['showEditParentDialog']()).toBe(false);
      expect(parents.list).toHaveBeenCalledTimes(2);
    });

    it('עריכה שנכשלה נשארת פתוחה; עריכה לא תקינה לא נשלחת', () => {
      const component = create();
      component.openEditParentDialog(parent('p1', 'אביבה'));
      component['editParentForm'].patchValue({ fullName: '' });
      component.saveEditParent();
      expect(parents.update).not.toHaveBeenCalled();

      parents.update = vi.fn(() => throwError(() => new Error('x')));
      component['editParentForm'].patchValue({ fullName: 'אביבה' });
      component.saveEditParent();
      expect(component['showEditParentDialog']()).toBe(true);
      expect(component['savingEditParent']()).toBe(false);
    });

    it('בלי הורה בעריכה, שמירה לא עושה דבר', () => {
      const component = create();
      component.saveEditParent();
      expect(parents.update).not.toHaveBeenCalled();
    });

    it('שליחה חוזרת של הזמנה להורה; כישלון מודיע ומרענן את המצב', () => {
      const component = create();
      component.resendParentInvitation(parent('p1', 'אביבה'));
      expect(parents.resendInvitation).toHaveBeenCalledWith('p1');
      expect(component['resendingId']()).toBeNull();
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ severity: 'success', detail: 'p1@example.com' }),
      );

      parents.resendInvitation = vi.fn(() => throwError(() => new Error('x')));
      component.resendParentInvitation(parent('p1', 'אביבה'));
      expect(component['resendingId']()).toBeNull();
      expect(toast).toHaveBeenLastCalledWith(expect.objectContaining({ severity: 'error' }));
      expect(parents.list).toHaveBeenCalledTimes(2);
    });
  });

  describe('תלמידות', () => {
    const item = (extra: Partial<StudentListItem> = {}): StudentListItem => ({
      id: 's1',
      fullName: 'נועה כהן',
      gradeLevel: "ה'",
      isActive: true,
      hasLogin: true,
      parentCount: 2,
      defaultPricePerLesson: 150,
      defaultDurationMinutes: 45,
      accountActivated: false,
      ...extra,
    });

    it('שליחה חוזרת של הזמנה לתלמידה לא פותחת גם את הכרטיס שלה', () => {
      const component = create();
      const click = new MouseEvent('click', { cancelable: true });
      const stop = vi.spyOn(click, 'stopPropagation');

      component.resendStudentInvitation(click, item());

      expect(stop).toHaveBeenCalled();
      expect(students.resendInvitation).toHaveBeenCalledWith('s1');
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ severity: 'success', detail: 'נועה כהן' }),
      );
    });

    it('שליחה חוזרת שנכשלה — הודעה, והרשימה מתרעננת', () => {
      students.resendInvitation = vi.fn(() => throwError(() => new Error('x')));
      const component = create();

      component.resendStudentInvitation(new MouseEvent('click'), item());

      expect(component['resendingId']()).toBeNull();
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
      expect(students.list).toHaveBeenCalledTimes(2);
    });

    it('הוספה שנכשלה משאירה את הטופס פתוח, עם ההודעה מהשרת', () => {
      students.create = vi.fn(() => throwError(() => ({ error: { message: 'המייל כבר בשימוש' } })));
      const component = create();
      component.openStudentDialog();
      component['studentForm'].patchValue({ fullName: 'דנה', gender: Gender.Female });

      component.saveStudent();

      expect(component['showStudentDialog']()).toBe(true);
      expect(component['savingStudent']()).toBe(false);
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ detail: 'המייל כבר בשימוש' }));
    });

    it('טופס תלמידה בלי מגדר אינו נשלח', () => {
      const component = create();
      component.openStudentDialog();
      component['studentForm'].patchValue({ fullName: 'דנה' });

      component.saveStudent();

      expect(students.create).not.toHaveBeenCalled();
      expect(component['studentForm'].controls.gender.touched).toBe(true);
    });

    it('לחיצה על שורה פותחת את כרטיס התלמידה', () => {
      const component = create();
      component.openStudent(item());
      expect(navigate).toHaveBeenCalledWith(['/app/students', 's1']);
    });

    it('טעינה שנכשלה לא משאירה את המסך בטעינה, ומודיעה — כדי שלא תיראה כמו "אין תלמידים"', () => {
      students.list = vi.fn(() => throwError(() => new Error('x')));
      expect(create()['loading']()).toBe(false);
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ severity: 'error', detail: 'טעינת התלמידים נכשלה.' }),
      );
    });

    it('רשימת הורים שלא נטענה — הודעה, ולא "אין הורים עדיין" בשקט', () => {
      parents.list = vi.fn(() => throwError(() => new Error('x')));
      const component = create();
      expect(component['parents']()).toEqual([]);
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ severity: 'error', detail: 'טעינת ההורים נכשלה.' }),
      );
    });

    it('ייצוא: שורה לכל תלמידה, עם ערכים חסרים כריקים', async () => {
      students.list = vi.fn(() =>
        of([
          item(),
          item({
            id: 's2',
            fullName: 'איתי',
            gradeLevel: null,
            isActive: false,
            defaultPricePerLesson: null,
            defaultDurationMinutes: null,
          }),
        ]),
      );
      let blob: Blob | undefined;
      vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
        blob = b as Blob;
        return 'blob:x';
      });
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
      const click = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => undefined);
      const component = create();

      component.exportStudents();

      expect((click.mock.instances[0] as unknown as HTMLAnchorElement).download).toBe(
        'תלמידים.csv',
      );
      expect((await blob!.text()).split('\r\n')).toEqual([
        'שם,כיתה,סטטוס,מספר הורים,מחיר לשיעור,משך (דק׳)',
        "נועה כהן,ה',פעיל,2,150,45",
        'איתי,,לא פעיל,2,,',
      ]);
    });
  });
});
