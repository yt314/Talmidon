import { TestBed } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { vi } from 'vitest';
import { DataExportComponent } from './data-export.component';
import { DataExportService } from './export.service';

/** הורדת הנתונים: כפתור לכל סוג, מצב טעינה על הכפתור שנלחץ, והודעה כשההורדה נכשלת. */
describe('DataExportComponent', () => {
  let download: ReturnType<typeof vi.fn>;
  let toast: { add: ReturnType<typeof vi.fn> };
  let component: DataExportComponent;

  beforeEach(() => {
    download = vi.fn(() => Promise.resolve());
    toast = { add: vi.fn() };
    TestBed.configureTestingModule({
      imports: [DataExportComponent],
      providers: [
        { provide: DataExportService, useValue: { download } },
        { provide: MessageService, useValue: toast }
      ]
    });
    const fixture = TestBed.createComponent(DataExportComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('כפתור לכל אחד משלושת הקבצים', () => {
    expect(component['items'].map(i => i.kind)).toEqual(['students', 'lessons', 'payments']);
  });

  it('הכפתור שנלחץ טוען עד שההורדה מסתיימת', async () => {
    let finish!: () => void;
    download.mockReturnValue(new Promise<void>(resolve => (finish = resolve)));

    component['download']('lessons');
    expect(download).toHaveBeenCalledWith('lessons');
    expect(component['busy']()).toBe('lessons');

    finish();
    await vi.waitFor(() => expect(component['busy']()).toBeNull());
    expect(toast.add).not.toHaveBeenCalled();
  });

  it('כשההורדה נכשלת: מודיע, ומפסיק לטעון', async () => {
    download.mockReturnValue(Promise.reject(new Error('down')));

    component['download']('payments');

    await vi.waitFor(() => expect(component['busy']()).toBeNull());
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error', detail: 'ההורדה נכשלה. נסי שוב.' })
    );
  });
});
