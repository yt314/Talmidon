import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShareProfileComponent } from './share-profile.component';

/**
 * שיתוף הכרטיס הציבורי של המורה: העתקת הקישור, וואטסאפ, מייל וקוד סריקה להדפסה.
 * זו הדרך שלה להביא תלמידים, ולכן הקישור חייב להיות נכון והכפתורים חייבים לעבוד.
 */
describe('ShareProfileComponent', () => {
  let fixture: ComponentFixture<ShareProfileComponent>;
  let component: ShareProfileComponent;
  let toast: { add: ReturnType<typeof vi.fn> };
  let open: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    toast = { add: vi.fn() };
    TestBed.configureTestingModule({
      imports: [ShareProfileComponent],
      providers: [{ provide: MessageService, useValue: toast }],
    });
    fixture = TestBed.createComponent(ShareProfileComponent);
    fixture.componentRef.setInput('teacherId', 't-123');
    fixture.componentRef.setInput('teacherName', 'רחל לוי');
    component = fixture.componentInstance;
    open = vi.spyOn(window, 'open').mockReturnValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('הקישור הוא הכרטיס הציבורי בכתובת שבה האתר רץ', () => {
    expect(component['url']()).toBe(`${location.origin}/teachers/t-123`);
  });

  it('העתקה: הכפתור מראה "הועתק" ואחרי רגע חוזר', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    await component['copy']();

    expect(writeText).toHaveBeenCalledWith(`${location.origin}/teachers/t-123`);
    expect(component['copied']()).toBe(true);
    vi.advanceTimersByTime(2500);
    expect(component['copied']()).toBe(false);
  });

  it('העתקה שנחסמה מסבירה איך להעתיק ידנית', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new Error('denied')) },
      configurable: true,
    });

    await component['copy']();

    expect(component['copied']()).toBe(false);
    expect(toast.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
  });

  it('וואטסאפ נפתח למסך בחירת נמען, עם שם המורה והקישור', () => {
    component['shareWhatsapp']();

    const [url, target] = open.mock.calls[0] as [string, string];
    expect(url.startsWith('https://wa.me/?text=')).toBe(true);
    const text = decodeURIComponent(url.split('text=')[1]);
    expect(text).toBe(`רחל לוי — שיעורים פרטיים\n${location.origin}/teachers/t-123`);
    expect(target).toBe('_blank');
  });

  it('מייל נפתח עם נושא ותוכן מוכנים', () => {
    component['shareEmail']();

    const [url] = open.mock.calls[0] as [string];
    expect(url.startsWith('mailto:?subject=')).toBe(true);
    expect(decodeURIComponent(url)).toContain('שיעורים פרטיים — רחל לוי');
    expect(decodeURIComponent(url)).toContain('/teachers/t-123');
  });

  it('בלי שם — הטקסט עדיין קריא', () => {
    fixture.componentRef.setInput('teacherName', '  ');

    component['shareWhatsapp']();

    const [url] = open.mock.calls[0] as [string];
    expect(decodeURIComponent(url.split('text=')[1])).toBe(
      `שיעורים פרטיים\n${location.origin}/teachers/t-123`,
    );
  });

  it('קוד הסריקה נוצר רק כשפותחים את החלון, ואז אפשר להוריד אותו', async () => {
    TestBed.tick();
    expect(component['qrDataUrl']()).toBeNull();

    component['qrOpen'].set(true);
    TestBed.tick();
    await vi.waitFor(() => expect(component['qrDataUrl']()).toMatch(/^data:image\/png;base64,/));

    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    component['downloadQr']();
    const link = click.mock.instances[0] as unknown as HTMLAnchorElement;
    expect(link.download).toBe('talmidon-qr.png');
    expect(link.href).toBe(component['qrDataUrl']());
  });

  it('לפני שהקוד מוכן, הורדה לא עושה דבר', () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click');
    component['downloadQr']();
    expect(click).not.toHaveBeenCalled();
  });
});
