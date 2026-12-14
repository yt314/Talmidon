import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TeacherProfileService } from '../profile/profile.service';
import { TeacherPhoto } from './teacher-photo';

function photoWith(
  service: Partial<Record<'uploadPhoto' | 'deletePhoto', ReturnType<typeof vi.fn>>>,
) {
  return new TeacherPhoto(service as unknown as TeacherProfileService);
}

/** שדה קובץ שנבחרה בו תמונה. */
const pick = (file?: File) => {
  const input = { files: file ? [file] : [], value: file?.name ?? '' };
  return { input, event: { target: input } as unknown as Event };
};

const image = new File(['x'], 'me.png', { type: 'image/png' });

/**
 * jsdom אינו מפענח תמונות ואינו מצייר. התחליפים כאן מאפשרים לחיתוך ולהקטנה לרוץ עד הסוף,
 * או להיכשל כמו שקובץ פגום נכשל בדפדפן.
 */
function stubImageDecoding(decodes = true): void {
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => {
      if (!decodes) throw new DOMException('The source image could not be decoded.');
      return { width: 800, height: 800, close: vi.fn() };
    }),
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: vi.fn(),
  } as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) =>
    callback(new Blob(['jpeg'], { type: 'image/jpeg' })),
  );
}

describe('TeacherPhoto', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('מציג את התמונה עם חותם הגרסה שלה, ובלי תמונה — כלום', () => {
    const photo = photoWith({});
    photo.show('t1', 64);
    expect(photo.url()).toContain('t1');
    expect(photo.url()).toContain('64');

    photo.show('t1', null);
    expect(photo.url()).toBeNull();
  });

  it('קובץ שאינו תמונה נדחה, והשדה מתאפס כדי שאותו קובץ יוכל להיבחר שוב', async () => {
    const uploadPhoto = vi.fn();
    const photo = photoWith({ uploadPhoto });
    const input = {
      files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })],
      value: 'a.pdf',
    };

    await photo.upload({ target: input } as unknown as Event);

    expect(photo.error()).toBe('יש לבחור קובץ תמונה.');
    expect(input.value).toBe('');
    expect(uploadPhoto).not.toHaveBeenCalled();
  });

  it('הסרה מנקה את התמונה; כשל מוצג כשגיאה', () => {
    const ok = photoWith({ deletePhoto: vi.fn(() => of(undefined)) });
    ok.show('t1', 64);
    ok.remove();
    expect(ok.url()).toBeNull();
    expect(ok.busy()).toBe(false);

    const failing = photoWith({ deletePhoto: vi.fn(() => throwError(() => new Error('boom'))) });
    failing.remove();
    expect(failing.error()).toBeTruthy();
    expect(failing.busy()).toBe(false);
  });

  it('בלי קובץ (הבחירה בוטלה) — כלום', async () => {
    const uploadPhoto = vi.fn();
    const photo = photoWith({ uploadPhoto });

    await photo.upload(pick().event);

    expect(uploadPhoto).not.toHaveBeenCalled();
    expect(photo.busy()).toBe(false);
    expect(photo.error()).toBeNull();
  });

  it('תמונה תקינה — מועלית כ-JPEG ריבועי, והכתובת מתעדכנת לגרסה החדשה', async () => {
    stubImageDecoding();
    const uploadPhoto = vi.fn(() => of({ photoVersion: 99 }));
    const onUploaded = vi.fn();
    const photo = new TeacherPhoto({ uploadPhoto } as unknown as TeacherProfileService, onUploaded);
    photo.show('t1', 64);
    const { input, event } = pick(image);

    await photo.upload(event);

    const blob = (uploadPhoto.mock.calls[0] as unknown[])[0] as Blob;
    expect(blob.type).toBe('image/jpeg');
    expect(photo.url()).toContain('99');
    expect(photo.busy()).toBe(false);
    expect(onUploaded).toHaveBeenCalled();
    expect(input.value).toBe('');
  });

  it('השרת דחה את ההעלאה — ההודעה שלו מוצגת', async () => {
    stubImageDecoding();
    const photo = photoWith({
      uploadPhoto: vi.fn(() => throwError(() => ({ error: { message: 'הקובץ גדול מדי' } }))),
    });

    await photo.upload(pick(image).event);

    expect(photo.error()).toBe('הקובץ גדול מדי');
    expect(photo.busy()).toBe(false);
  });

  it('תמונה שהדפדפן לא מצליח לקרוא — הודעה שמציעה תמונה אחרת, בלי פנייה לשרת', async () => {
    stubImageDecoding(false);
    const uploadPhoto = vi.fn();
    const photo = photoWith({ uploadPhoto });

    await photo.upload(pick(image).event);

    expect(photo.error()).toBe('לא הצלחנו לקרוא את הקובץ. נסי תמונה אחרת.');
    expect(photo.busy()).toBe(false);
    expect(uploadPhoto).not.toHaveBeenCalled();
  });
});
