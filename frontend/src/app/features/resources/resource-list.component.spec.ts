import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ResourceListComponent } from './resource-list.component';
import {
  PortalResource,
  detectResourceKind,
  resourceHost,
  resourceKindLabel,
} from './resources.models';

const resource = (
  id: string,
  url: string,
  extra: Partial<PortalResource> = {},
): PortalResource => ({
  id,
  studentId: 's1',
  studentName: 'נועה',
  title: `חומר ${id}`,
  url,
  description: null,
  createdAt: '2026-03-01T10:00:00Z',
  ...extra,
});

/** זיהוי סוג הקישור: אייקון וצבע לכל חומר, ונפילה בטוחה לקישור רגיל. */
describe('resource kinds', () => {
  it.each([
    ['https://www.youtube.com/watch?v=abc', 'video'],
    ['https://youtu.be/abc', 'video'],
    ['https://vimeo.com/123', 'video'],
    ['https://example.com/files/Worksheet.PDF', 'pdf'],
    ['https://docs.google.com/document/d/1', 'document'],
    ['https://drive.google.com/file/d/1', 'drive'],
    ['https://www.dropbox.com/s/1', 'drive'],
    ['https://onedrive.live.com/?id=1', 'drive'],
    ['https://1drv.ms/w/s!abc', 'drive'],
    ['https://example.com/page', 'link'],
    ['not a url', 'link'],
  ])('%s → %s', (url, kind) => {
    expect(detectResourceKind(url)).toBe(kind);
  });

  it.each([
    'https://youtube.com.example.net/watch',
    'https://notyoutube.com/watch',
    'https://drive.google.com.example.net/file',
    'https://example.net/?u=youtube.com',
  ])('אתר זר שהשם המוכר רק מופיע בכתובת שלו נשאר קישור רגיל: %s', (url) => {
    expect(detectResourceKind(url)).toBe('link');
  });

  it('PDF בגוגל דרייב נחשב PDF, כי זה מה שייפתח', () => {
    expect(detectResourceKind('https://drive.google.com/files/notes.pdf')).toBe('pdf');
  });

  it('הדומיין מוצג בלי www, וכתובת לא תקינה מוצגת כמו שהיא', () => {
    expect(resourceHost('https://www.youtube.com/watch?v=abc')).toBe('youtube.com');
    expect(resourceHost('not a url')).toBe('not a url');
  });

  it('לכל סוג תווית בעברית', () => {
    expect(resourceKindLabel('https://youtu.be/abc')).toBe('סרטון');
    expect(resourceKindLabel('https://example.com')).toBe('קישור');
  });
});

/** רשימת החומרים, שנראית אותו דבר אצל המורה ובשני הפורטלים. */
describe('ResourceListComponent', () => {
  let fixture: ComponentFixture<ResourceListComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ResourceListComponent] });
    fixture = TestBed.createComponent(ResourceListComponent);
    fixture.componentRef.setInput('resources', [
      resource('1', 'https://youtu.be/abc', { description: 'לצפות לפני השיעור' }),
      resource('2', 'https://www.example.com/page', { studentName: 'איתי' }),
    ]);
  });

  const render = () => {
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('כל חומר הוא קישור שנפתח בלשונית חדשה, בלי גישה לחלון שפתח אותו', () => {
    const links = [...render().querySelectorAll<HTMLAnchorElement>('a.resource-title')];

    expect(links.map((a) => a.textContent)).toEqual(['חומר 1', 'חומר 2']);
    expect(links[0].href).toBe('https://youtu.be/abc');
    expect(links.every((a) => a.target === '_blank' && a.rel === 'noopener noreferrer')).toBe(true);
  });

  it('קישור javascript: שהוזן כחומר אינו מגיע ל-href כמו שהוא', () => {
    fixture.componentRef.setInput('resources', [resource('x', 'javascript:alert(1)')]);
    const link = render().querySelector<HTMLAnchorElement>('a.resource-title')!;
    expect(link.getAttribute('href')).not.toBe('javascript:alert(1)');
  });

  it('סוג, דומיין ותיאור מוצגים; אייקון לפי הסוג', () => {
    const el = render();
    const [first, second] = [...el.querySelectorAll('.resource-item')];

    expect(first.querySelector('.resource-meta')!.textContent).toContain('סרטון · youtu.be');
    expect(first.querySelector('.resource-icon i')!.className).toContain('pi-video');
    expect(first.querySelector('.resource-description')!.textContent).toBe('לצפות לפני השיעור');
    expect(second.querySelector('.resource-description')).toBeNull();
    expect(second.querySelector('.resource-meta')!.textContent).toContain('example.com');
  });

  it('שם התלמיד מוצג רק כשמבקשים (הורה עם כמה ילדים)', () => {
    expect(render().textContent).not.toContain('איתי');

    fixture.componentRef.setInput('showStudentName', true);
    expect(render().querySelectorAll('.resource-meta')[1].textContent).toContain('איתי');
  });

  it('כפתור מחיקה רק למורה, והוא מוסר את החומר הנכון', () => {
    expect(render().querySelector('p-button')).toBeNull();

    fixture.componentRef.setInput('deletable', true);
    const removed = vi.fn();
    fixture.componentInstance.remove.subscribe(removed);
    const buttons = render().querySelectorAll<HTMLButtonElement>('p-button button');
    expect(buttons[1].getAttribute('aria-label')).toBe('מחיקת חומר 2');

    buttons[1].click();

    expect(removed).toHaveBeenCalledWith(expect.objectContaining({ id: '2' }));
  });
});
