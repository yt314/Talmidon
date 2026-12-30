import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { ThemeToggleComponent } from '../../../shared/ui/theme-toggle.component';

/**
 * דף "אודות": מה האתר, למי הוא מיועד ומה יש בו. נכתב גם בשביל גורמי סינון
 * ואישור אתרים, שצריכים להבין בקריאה אחת מה מטרת האתר ואיזה תוכן מופיע בו.
 */
@Component({
  selector: 'app-about',
  imports: [RouterLink, ButtonModule, ThemeToggleComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="library-page">
      <header class="library-header">
        <a routerLink="/" class="brand" style="color: inherit">
          <span class="brand-mark"><i class="pi pi-graduation-cap"></i></span>
          תלמידון
        </a>
        <div class="flex align-items-center gap-2">
          <app-theme-toggle />
          <p-button label="לספריית המורות" icon="pi pi-arrow-left" routerLink="/" />
        </div>
      </header>

      <main class="about-page">
        <span class="section-eyebrow section-eyebrow-start">אודות</span>
        <h1>מה זה תלמידון?</h1>
        <p class="about-lead">
          תלמידון הוא אתר לניהול שיעורים פרטיים. מורות פרטיות מנהלות בו את התלמידות, את
          השיעורים ואת התשלומים, והורים יכולים למצוא בו מורה פרטית לפי מקצוע ועיר.
        </p>

        <section>
          <h2>למי האתר מיועד</h2>
          <ul>
            <li>
              <strong>מורות פרטיות</strong>, כולל מורות מבית הספר שמלמדות גם פרטי, שרוצות מקום
              אחד ליומן, להערות על כל שיעור ולמעקב אחרי תשלומים.
            </li>
            <li>
              <strong>הורים</strong> שמחפשים מורה פרטית לילד, ושרוצים לראות את השיעורים, את
              ההערות שהמורה שיתפה ואת מצב התשלומים.
            </li>
            <li>
              <strong>תלמידים</strong> שהמורה פתחה להם חשבון, כדי לראות את מערכת השיעורים
              וחומרי לימוד.
            </li>
          </ul>
        </section>

        <section>
          <h2>מה יש באתר</h2>
          <ul>
            <li>
              <strong>ספריית מורות פתוחה לכולם:</strong> לכל מורה שבחרה להופיע בה יש דף עם שם,
              עיר, מקצועות, מחיר לשיעור, כמה מילים על עצמה, פרטי קשר שהיא בחרה לפרסם, ותמונה
              אם העלתה אחת.
            </li>
            <li>
              <strong>מערכת ניהול למורה, עם כניסה בסיסמה:</strong> יומן שיעורים, הערות
              פדגוגיות, חומרי לימוד, חיובים ודוחות.
            </li>
            <li>
              <strong>כניסה אישית להורים ולתלמידים:</strong> כל אחד רואה רק את מה שנוגע אליו.
              התלמידים לא רואים מידע על תשלומים.
            </li>
            <li>
              <strong>הודעות</strong> רק בין המורה לבין ההורים והתלמידים שלה. אין באתר פורום,
              צ׳אט פתוח או אפשרות לפנות לאנשים זרים.
            </li>
          </ul>
        </section>

        <section>
          <h2>איך האתר עובד</h2>
          <p>
            הורים מחפשים מורה, קוראים עליה ופונים אליה ישירות. תלמידון לא גובה עמלה ולא נמצא
            באמצע בין ההורים למורה. ההרשמה למורות חינם. כל מורה רואה רק את התלמידים שלה, והמידע
            של מורות שונות נשמר בנפרד.
          </p>
          <p>
            מנהלת האתר יכולה לחסום חשבון של מורה ולעבור על הצעות למקצועות חדשים, כדי שהספרייה
            תישאר מסודרת.
          </p>
        </section>

        <section>
          <h2>מי עומדת מאחורי האתר</h2>
          <p>
            את תלמידון בנתה יהודית, מורה פרטית וסטודנטית להנדסת תוכנה. האתר בעברית, מיועד
            לישראל, ומכיר את לוח השנה העברי: שיעורים קבועים מדלגים על חגים וערבי חג.
          </p>
          <p>
            האתר עדיין בהרצה. לשאלות ולהערות אפשר לכתוב דרך הכפתור "בהרצה" שבפינת המסך.
          </p>
        </section>
      </main>

      <footer class="site-footer">
        <div class="site-footer-legal">© {{ year }} תלמידון</div>
      </footer>
    </div>
  `,
})
export class AboutComponent {
  protected readonly year = new Date().getFullYear();
}
