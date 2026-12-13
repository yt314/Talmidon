import { TestBed } from '@angular/core/testing';
import { CalendarOptions } from 'fullcalendar';
import { vi } from 'vitest';
import { LessonCalendarComponent } from './lesson-calendar.component';

/** matchMedia שאפשר לשנות את תוצאתו ולהפעיל את מאזין ה-change שלו. */
function stubScreen(narrow: boolean) {
  const listeners = new Set<(e: { matches: boolean }) => void>();
  const media = {
    matches: narrow,
    addEventListener: vi.fn((_t: string, fn: (e: { matches: boolean }) => void) =>
      listeners.add(fn),
    ),
    removeEventListener: vi.fn((_t: string, fn: (e: { matches: boolean }) => void) =>
      listeners.delete(fn),
    ),
  };
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn(() => media),
  });
  return {
    media,
    rotate(nowNarrow: boolean) {
      listeners.forEach((fn) => fn({ matches: nowNarrow }));
    },
  };
}

type Callback = (...args: never[]) => unknown;

/**
 * העטיפה סביב FullCalendar: התצוגה לפי רוחב המסך, והמרת הלחיצות והגרירות לאירועים של
 * הרכיב. FullCalendar עצמו לא מוצג כאן — נבדקות רק ההגדרות שהעטיפה מעבירה לו.
 */
describe('LessonCalendarComponent', () => {
  function create(narrow = false) {
    const screen = stubScreen(narrow);
    TestBed.overrideComponent(LessonCalendarComponent, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(LessonCalendarComponent);
    const component = fixture.componentInstance;
    const options = (): CalendarOptions => component['calendarOptions']();
    const call = (name: keyof CalendarOptions, ...args: unknown[]) =>
      (options()[name] as unknown as Callback)(...(args as never[]));
    return { fixture, component, options, call, screen };
  }

  afterEach(() => vi.restoreAllMocks());

  describe('תצוגה', () => {
    it('במסך רחב נפתח על השבוע ברשת שעות, בגובה קבוע', () => {
      const { options } = create(false);

      expect(options().initialView).toBe('timeGridWeek');
      expect(options().headerToolbar).toMatchObject({ end: 'dayGridMonth,timeGridWeek' });
      expect(options().height).toBe('68vh');
    });

    it('בטלפון נפתח כסדר יום, בגובה התוכן', () => {
      const { options } = create(true);

      expect(options().initialView).toBe('listWeek');
      expect(options().headerToolbar).toMatchObject({ end: 'listWeek,dayGridMonth' });
      expect(options().height).toBe('auto');
    });

    it('מתחלף כשמסובבים את המכשיר, ומפסיק להאזין כשהרכיב נהרס', () => {
      const { fixture, options, screen } = create(false);

      screen.rotate(true);
      expect(options().initialView).toBe('listWeek');

      fixture.destroy();
      expect(screen.media.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function));
    });

    it('מעביר את הקלטים, ובלי שעות עבודה אינו מדגיש דבר', () => {
      const { fixture, options } = create();
      const events = [{ id: 'e1' }];
      fixture.componentRef.setInput('events', events);
      fixture.componentRef.setInput('selectable', true);
      fixture.componentRef.setInput('editable', true);
      fixture.componentRef.setInput('allDaySlot', true);
      fixture.componentRef.setInput('initialView', 'dayGridMonth');

      expect(options()).toMatchObject({
        events,
        selectable: true,
        editable: true,
        allDaySlot: true,
        initialView: 'dayGridMonth',
        businessHours: false,
      });

      const hours = [{ daysOfWeek: [0], startTime: '16:00', endTime: '20:00' }];
      fixture.componentRef.setInput('businessHours', hours);
      expect(options().businessHours).toBe(hours);
    });

    it('מסמן את היום הנוכחי בעמודה ובכותרת', () => {
      const { call } = create();

      expect(call('dayLaneClass', { isToday: true })).toBe('cal-today-lane');
      expect(call('dayLaneClass', { isToday: false })).toBe('');
      expect(call('dayHeaderClass', { isToday: true })).toBe('cal-today-header');
      expect(call('dayHeaderClass', { isToday: false })).toBe('');
    });

    it('כותרת היום: אות היום מעל מספר התאריך, ועיגול ביום הנוכחי', () => {
      const { call } = create();
      const date = new Date(2026, 11, 10);

      const today = call('dayHeaderContent', { date, isToday: true }) as {
        domNodes: HTMLElement[];
      };
      const [head] = today.domNodes;
      expect(head.querySelector('.cal-dayhead-dow')!.textContent).toBe(
        new Intl.DateTimeFormat('he-IL', { weekday: 'narrow' }).format(date),
      );
      expect(head.querySelector('.cal-dayhead-num')!.textContent).toBe('10');
      expect(head.querySelector('.cal-dayhead-today')).not.toBeNull();

      const other = call('dayHeaderContent', { date, isToday: false }) as {
        domNodes: HTMLElement[];
      };
      expect(other.domNodes[0].querySelector('.cal-dayhead-today')).toBeNull();
    });

    it.each([
      [{ buttonGroup: true, isSelected: false, isIconOnly: false }, 'cal-btn cal-btn-in-group'],
      [
        { buttonGroup: false, isSelected: true, isIconOnly: true },
        'cal-btn cal-btn-solo cal-btn-selected cal-btn-icon',
      ],
    ])('מחלקות לכפתורי הסרגל: %o', (info, classes) => {
      expect(create().call('buttonClass', info)).toBe(classes);
    });
  });

  describe('פעולות', () => {
    it('בחירת משבצת שעות מעבירה את הטווח כמו שהוא', () => {
      const { component, call } = create();
      const selected = vi.fn();
      component.slotSelected.subscribe(selected);
      const start = new Date(2026, 11, 10, 16, 0);
      const end = new Date(2026, 11, 10, 17, 30);

      call('select', { allDay: false, start, end });

      expect(selected).toHaveBeenCalledWith({ start, end });
    });

    it('בחירת יום שלם מציעה שעה אחת מ-9:00 באותו יום', () => {
      const { component, call } = create();
      const selected = vi.fn();
      component.slotSelected.subscribe(selected);

      call('select', { allDay: true, start: new Date(2026, 11, 10), end: new Date(2026, 11, 11) });

      expect(selected).toHaveBeenCalledWith({
        start: new Date(2026, 11, 10, 9, 0),
        end: new Date(2026, 11, 10, 10, 0),
      });
    });

    it('לחיצה על אירוע אינה פותחת קישור, ומעבירה את פרטיו', () => {
      const { component, call } = create();
      const clicked = vi.fn();
      component.eventClicked.subscribe(clicked);
      const preventDefault = vi.fn();
      const props = { kind: 'lesson', refId: 'l1' };

      call('eventClick', { jsEvent: { preventDefault }, event: { extendedProps: props } });

      expect(preventDefault).toHaveBeenCalled();
      expect(clicked).toHaveBeenCalledWith(props);
    });

    it.each([
      ['eventDrop', 'eventDropped'],
      ['eventResize', 'eventResized'],
    ] as const)('%s מעביר את המועד החדש ואת האפשרות לבטל', (option, output) => {
      const { component, call } = create();
      const emitted = vi.fn();
      component[output].subscribe(emitted);
      const start = new Date(2026, 11, 11, 10, 0);
      const end = new Date(2026, 11, 11, 11, 0);
      const revert = vi.fn();

      call(option, {
        event: { start, end, extendedProps: { kind: 'lesson', refId: 'l1' } },
        revert,
      });

      expect(emitted).toHaveBeenCalledWith({ refId: 'l1', start, end, revert });
    });
  });
});
