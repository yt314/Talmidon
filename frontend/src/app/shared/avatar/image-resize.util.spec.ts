import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cropToSquareJpeg } from './image-resize.util';

/**
 * תמונת פרופיל מוקטנת בדפדפן לפני ההעלאה: ריבוע מרכזי, JPEG, ובגודל שבו היא מוצגת.
 * jsdom אינו מצייר, ולכן הבדיקה בודקת מה התבקש מהקנבס, לא את הפיקסלים.
 */
describe('cropToSquareJpeg', () => {
  let bitmap: { width: number; height: number; close: ReturnType<typeof vi.fn> };
  let ctx: { drawImage: ReturnType<typeof vi.fn>; imageSmoothingQuality: string };
  let toBlob: ReturnType<typeof vi.fn>;
  let canvas: HTMLCanvasElement | undefined;
  const jpeg = new Blob(['jpeg'], { type: 'image/jpeg' });
  const file = new File(['raw'], 'photo.png', { type: 'image/png' });

  function withBitmap(width: number, height: number): void {
    bitmap = { width, height, close: vi.fn() };
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => bitmap),
    );
  }

  beforeEach(() => {
    withBitmap(1200, 800);
    ctx = { drawImage: vi.fn(), imageSmoothingQuality: 'low' };
    toBlob = vi.fn((callback: BlobCallback) => callback(jpeg));
    const create = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const element = create(tag);
      if (tag === 'canvas') {
        canvas = element as HTMLCanvasElement;
        vi.spyOn(canvas, 'getContext').mockReturnValue(ctx as never);
        canvas.toBlob = toBlob as never;
      }
      return element;
    });
  });

  afterEach(() => {
    canvas = undefined;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('תמונה רוחבית — חותך את הריבוע המרכזי ומקטין ל-400 על 400', async () => {
    const result = await cropToSquareJpeg(file);

    expect(result).toBe(jpeg);
    expect(createImageBitmap).toHaveBeenCalledWith(file);
    expect(canvas!.width).toBe(400);
    expect(canvas!.height).toBe(400);
    // 1200×800: הריבוע הוא 800, והוא מתחיל 200 פיקסלים מהשמאל
    expect(ctx.drawImage).toHaveBeenCalledWith(bitmap, 200, 0, 800, 800, 0, 0, 400, 400);
    expect(ctx.imageSmoothingQuality).toBe('high');
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.85);
  });

  it('תמונה לאורך — החיתוך מלמעלה ומלמטה', async () => {
    withBitmap(600, 1000);

    await cropToSquareJpeg(file);

    expect(ctx.drawImage).toHaveBeenCalledWith(bitmap, 0, 200, 600, 600, 0, 0, 400, 400);
  });

  it('גודל ואיכות אחרים — כפי שהתבקשו', async () => {
    await cropToSquareJpeg(file, 128, 0.7);

    expect(canvas!.width).toBe(128);
    expect(ctx.drawImage).toHaveBeenCalledWith(bitmap, 200, 0, 800, 800, 0, 0, 128, 128);
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.7);
  });

  it('התמונה המקורית משתחררת מהזיכרון בסיום', async () => {
    await cropToSquareJpeg(file);

    expect(bitmap.close).toHaveBeenCalled();
  });

  it('בלי הקשר ציור — שגיאה, והתמונה עדיין משתחררת', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.mocked(document.createElement).mockRestore();

    await expect(cropToSquareJpeg(file)).rejects.toThrow('2d context unavailable');
    expect(bitmap.close).toHaveBeenCalled();
  });

  it('הדפדפן לא הפיק קובץ — שגיאה, והתמונה עדיין משתחררת', async () => {
    toBlob.mockImplementation((callback: BlobCallback) => callback(null));

    await expect(cropToSquareJpeg(file)).rejects.toThrow('toBlob failed');
    expect(bitmap.close).toHaveBeenCalled();
  });

  it('קובץ שאינו תמונה — השגיאה של הדפדפן עוברת הלאה', async () => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => {
        throw new DOMException('The source image could not be decoded.', 'InvalidStateError');
      }),
    );

    await expect(cropToSquareJpeg(file)).rejects.toThrow('could not be decoded');
  });
});
