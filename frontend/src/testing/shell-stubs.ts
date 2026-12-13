import { Component, input } from '@angular/core';

/**
 * תחליפים לרכיבי הסרגל העליון שמושכים נתונים מהשרת בעצמם (הודעות, התראות, חיפוש).
 * בבדיקה של מסגרת הפורטל הם אינם הנושא, ולכל אחד מהם בדיקות משלו.
 */
@Component({ selector: 'app-messages-icon', template: '' })
export class MessagesIconStub {
  readonly mode = input.required<'teacher' | 'portal'>();
  readonly link = input.required<string>();
}

@Component({ selector: 'app-notifications-bell', template: '' })
export class NotificationsBellStub {}

@Component({ selector: 'app-quick-search', template: '' })
export class QuickSearchStub {}

/** מסך ריק שהנתב יכול להציג בתוך המסגרת. */
@Component({ template: '' })
export class BlankPage {}
