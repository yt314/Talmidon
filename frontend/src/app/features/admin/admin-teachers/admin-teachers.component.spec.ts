import { TestBed } from '@angular/core/testing';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminTeacher } from '../admin.models';
import { AdminService } from '../admin.service';
import { AdminTeachersComponent } from './admin-teachers.component';

const teacher = (id: string, extra: Partial<AdminTeacher> = {}): AdminTeacher => ({
  id,
  fullName: 'רחל לוי',
  email: 'rachel@example.com',
  createdAt: '2026-01-01T10:00:00Z',
  isPublic: true,
  studentCount: 5,
  isLockedOut: false,
  ...extra,
});

/** רשימת המורות אצל המנהל, ונעילת חשבון — תמיד רק אחרי אישור. */
describe('AdminTeachersComponent', () => {
  let service: Record<'listTeachers' | 'lockTeacher' | 'unlockTeacher', ReturnType<typeof vi.fn>>;
  let toast: { add: ReturnType<typeof vi.fn> };
  let confirmed: Confirmation | undefined;
  let component: AdminTeachersComponent;

  beforeEach(() => {
    service = {
      listTeachers: vi.fn(() => of([teacher('t1'), teacher('t2', { isLockedOut: true })])),
      lockTeacher: vi.fn(() => of(undefined)),
      unlockTeacher: vi.fn(() => of(undefined)),
    };
    toast = { add: vi.fn() };
    confirmed = undefined;
    TestBed.configureTestingModule({
      imports: [AdminTeachersComponent],
      providers: [
        { provide: AdminService, useValue: service },
        { provide: MessageService, useValue: toast },
        {
          provide: ConfirmationService,
          useValue: { confirm: (c: Confirmation) => (confirmed = c) },
        },
      ],
    });
    component = TestBed.createComponent(AdminTeachersComponent).componentInstance;
    component.ngOnInit();
  });

  it('טוען את המורות', () => {
    expect(component['teachers']().map((t) => t.id)).toEqual(['t1', 't2']);
    expect(component['loading']()).toBe(false);
  });

  it('טעינה שנכשלה לא משאירה את המסך בטעינה', () => {
    service.listTeachers.mockReturnValue(throwError(() => new Error('x')));
    component.ngOnInit();
    expect(component['loading']()).toBe(false);
  });

  it('נעילה רק אחרי אישור, ואז הרשימה מתרעננת', () => {
    component.confirmLock(teacher('t1'));
    expect(confirmed!.message).toContain('רחל לוי');
    expect(service.lockTeacher).not.toHaveBeenCalled();

    confirmed!.accept!();

    expect(service.lockTeacher).toHaveBeenCalledWith('t1');
    expect(service.unlockTeacher).not.toHaveBeenCalled();
    expect(component['busyTeacherId']()).toBeNull();
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'success', summary: 'החשבון ננעל' }),
    );
    expect(service.listTeachers).toHaveBeenCalledTimes(2);
  });

  it('שחרור נעילה רק אחרי אישור', () => {
    component.confirmUnlock(teacher('t2', { isLockedOut: true }));
    expect(service.unlockTeacher).not.toHaveBeenCalled();

    confirmed!.accept!();

    expect(service.unlockTeacher).toHaveBeenCalledWith('t2');
    expect(service.lockTeacher).not.toHaveBeenCalled();
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ summary: 'הנעילה שוחררה' }));
  });

  it('פעולה שנכשלה משחררת את הכפתור, עם ההודעה מהשרת, ולא מרעננת', () => {
    service.lockTeacher.mockReturnValue(
      throwError(() => ({ error: { message: 'לא ניתן לנעול מנהל' } })),
    );
    component.confirmLock(teacher('t1'));

    confirmed!.accept!();

    expect(component['busyTeacherId']()).toBeNull();
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error', detail: 'לא ניתן לנעול מנהל' }),
    );
    expect(service.listTeachers).toHaveBeenCalledTimes(1);
  });
});
