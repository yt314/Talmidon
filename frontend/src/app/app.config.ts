import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { TitleStrategy, provideRouter, withViewTransitions } from '@angular/router';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { providePrimeNG } from 'primeng/config';
import { ConfirmationService, MessageService } from 'primeng/api';

import { routes } from './app.routes';
import { authInterceptor } from './core/auth/auth.interceptor';
import { serverWakeInterceptor } from './core/http/server-wake.interceptor';
import { HEBREW_TRANSLATION } from './core/i18n/primeng-hebrew';
import { TalmidonPreset } from './core/theme/talmidon-preset';
import { AppTitleStrategy } from './core/title/app-title.strategy';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // מעבר חלק בין מסכים במקום החלפה חדה; דפדפנים בלי התמיכה מתעלמים בשקט
    provideRouter(routes, withViewTransitions()),
    provideHttpClient(withFetch(), withInterceptors([authInterceptor, serverWakeInterceptor])),
    { provide: TitleStrategy, useClass: AppTitleStrategy },
    MessageService,
    ConfirmationService,
    providePrimeNG({
      ripple: true,
      // בלי זה רכיבי PrimeNG מייצרים את הטקסטים שלהם באנגלית
      translation: HEBREW_TRANSLATION,
      theme: {
        preset: TalmidonPreset,
        options: {
          // מצב כהה מופעל רק כשמוסיפים class .app-dark ל-<html>
          darkModeSelector: '.app-dark',
        },
      },
    }),
  ],
};
