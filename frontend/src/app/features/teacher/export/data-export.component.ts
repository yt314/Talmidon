import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { DatePickerModule } from 'primeng/datepicker';
import { extractErrorMessage } from '../../../core/http/extract-error-message';
import { toDateOnly } from '../../../shared/dates/date-only.util';
import { DataExportService, ExportKind, ExportRange } from './export.service';

/**
 * הורדת הנתונים של המורה.
 *
 * קיים כי הנתונים שלה אינם אמורים להיות לכודים כאן: רשימת התשלומים נדרשת לדוח שנתי,
 * רשימת התלמידות היא גיבוי, ומי שתרצה יום אחד לעבוד אחרת צריכה לצאת עם מה שהכניסה.
 *
 * טווח התאריכים חל על שיעורים ותשלומים — הדוח השנתי הוא שנה אחת, לא כל מה שנצבר.
 * תלמידות אינן אירוע בזמן, ולכן יורדות תמיד במלואן.
 */
@Component({
  selector: 'app-data-export',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, ButtonModule, CardModule, DatePickerModule],
  template: `
    <p-card>
      <h3 class="mt-0 mb-1">הנתונים שלך</h3>
      <p class="mt-0 mb-3 text-sm text-color-secondary">
        הורדה כקובץ שנפתח באקסל או בגיליון של גוגל — לגיבוי, לדוח שנתי, או פשוט כדי שיהיה לך עותק.
      </p>

      <fieldset class="border-none p-0 m-0 mb-3">
        <legend class="text-sm font-medium mb-2">טווח תאריכים לשיעורים ולתשלומים</legend>
        <div class="flex gap-3 flex-wrap align-items-end">
          <div class="flex flex-column gap-1">
            <label for="export-from" class="text-sm">מתאריך</label>
            <p-datepicker
              inputId="export-from"
              [ngModel]="from()"
              (ngModelChange)="from.set($event)"
              dateFormat="dd/mm/yy"
              placeholder="מההתחלה"
              [showIcon]="true"
              [showClear]="true"
              [appendTo]="'body'"
              [invalid]="rangeError() !== null"
              styleClass="w-12rem"
            />
          </div>
          <div class="flex flex-column gap-1">
            <label for="export-to" class="text-sm">עד תאריך</label>
            <p-datepicker
              inputId="export-to"
              [ngModel]="to()"
              (ngModelChange)="to.set($event)"
              dateFormat="dd/mm/yy"
              placeholder="עד הסוף"
              [showIcon]="true"
              [showClear]="true"
              [appendTo]="'body'"
              [invalid]="rangeError() !== null"
              styleClass="w-12rem"
            />
          </div>
          <div class="flex gap-1 flex-wrap">
            <p-button label="השנה" size="small" [text]="true" (onClick)="setYear(0)" />
            <p-button label="השנה שעברה" size="small" [text]="true" (onClick)="setYear(-1)" />
            <p-button label="הכול" size="small" [text]="true" (onClick)="clearRange()" />
          </div>
        </div>
        @if (rangeError(); as error) {
          <small role="alert" class="field-error block mt-2">{{ error }}</small>
        } @else {
          <small class="block mt-2 text-color-secondary">{{ rangeSummary() }}</small>
        }
      </fieldset>

      <div class="flex gap-2 flex-wrap">
        @for (item of items; track item.kind) {
          <p-button
            [label]="item.label"
            icon="pi pi-download"
            severity="secondary"
            [outlined]="true"
            [loading]="busy() === item.kind"
            [disabled]="item.ranged && rangeError() !== null"
            (onClick)="download(item.kind)"
          />
        }
      </div>
    </p-card>
  `,
})
export class DataExportComponent {
  private readonly service = inject(DataExportService);
  private readonly toast = inject(MessageService);

  protected readonly busy = signal<ExportKind | null>(null);
  protected readonly from = signal<Date | null>(null);
  protected readonly to = signal<Date | null>(null);

  protected readonly items: { kind: ExportKind; label: string; ranged: boolean }[] = [
    { kind: 'students', label: 'תלמידות', ranged: false },
    { kind: 'lessons', label: 'שיעורים', ranged: true },
    { kind: 'payments', label: 'תשלומים', ranged: true },
  ];

  protected readonly rangeError = computed(() => {
    const from = this.from();
    const to = this.to();
    return from && to && toDateOnly(from) > toDateOnly(to)
      ? 'תאריך ההתחלה מאוחר מתאריך הסיום.'
      : null;
  });

  protected readonly rangeSummary = computed(() => {
    const from = this.from();
    const to = this.to();
    if (!from && !to)
      return 'בלי טווח יורדים כל השיעורים וכל התשלומים. רשימת התלמידות יורדת תמיד במלואה.';
    // אותה צורה כמו בשדות התאריך, כדי שהסיכום ייקרא כמו מה שנבחר
    const format = (date: Date) => toDateOnly(date).split('-').reverse().join('/');
    if (from && to) return `שיעורים ותשלומים מ-${format(from)} עד ${format(to)}, כולל שני הימים.`;
    return from
      ? `שיעורים ותשלומים מ-${format(from)} והלאה.`
      : `שיעורים ותשלומים עד ${format(to!)}, כולל.`;
  });

  /** שנה קלנדרית: 0 היא השנה, ‎-1‎ השנה שעברה. שנת המס בישראל היא שנה קלנדרית. */
  protected setYear(offset: number): void {
    const year = new Date().getFullYear() + offset;
    this.from.set(new Date(year, 0, 1));
    this.to.set(new Date(year, 11, 31));
  }

  protected clearRange(): void {
    this.from.set(null);
    this.to.set(null);
  }

  protected download(kind: ExportKind): void {
    const ranged = this.items.find((i) => i.kind === kind)!.ranged;
    if (ranged && this.rangeError()) return;

    this.busy.set(kind);
    this.service
      .download(kind, ranged ? this.range() : {})
      .catch((err) =>
        this.toast.add({
          severity: 'error',
          summary: 'שגיאה',
          detail: extractErrorMessage(err, 'ההורדה נכשלה. נסי שוב.'),
        }),
      )
      .finally(() => this.busy.set(null));
  }

  private range(): ExportRange {
    const from = this.from();
    const to = this.to();
    return {
      ...(from ? { from: toDateOnly(from) } : {}),
      ...(to ? { to: toDateOnly(to) } : {}),
    };
  }
}
