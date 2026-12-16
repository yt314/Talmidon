import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  Route,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { routes } from './app.routes';
import { Role } from './core/auth/auth.models';
import { AuthService } from './core/auth/auth.service';
import { profileSetupGuard } from './core/auth/profile-setup.guard';

/** כל הנתיבים, כולל הילדים, עם הכתובת המלאה של כל אחד. */
function flatten(list: Route[], parent = ''): { url: string; route: Route }[] {
  return list.flatMap((route) => {
    const url = [parent, route.path].filter(Boolean).join('/');
    return [{ url, route }, ...flatten(route.children ?? [], url)];
  });
}

const all = flatten(routes);
const area = (path: string) => routes.find((r) => r.path === path)!;
const ROLES: Role[] = ['Teacher', 'Parent', 'Student', 'Admin'];

/**
 * מפת הנתיבים: מי נכנס לכל אזור, ושכל מסך באמת נטען.
 * טעות כאן לא נתפסת בבדיקות של המסכים עצמם — הן יוצרות את הרכיב ישירות.
 */
describe('app routes', () => {
  let roles: Role[];

  beforeEach(() => {
    roles = [];
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: () => true,
            hasRole: (role: Role) => roles.includes(role),
            homePath: () => '/',
          },
        },
      ],
    });
  });

  const enters = (path: string, role: Role) => {
    roles = [role];
    const guards = area(path).canActivate as CanActivateFn[];
    return guards.every(
      (guard) =>
        TestBed.runInInjectionContext(() =>
          guard({} as ActivatedRouteSnapshot, { url: `/${path}` } as RouterStateSnapshot),
        ) === true,
    );
  };

  it.each([
    ['app', 'Teacher'],
    ['parent', 'Parent'],
    ['student', 'Student'],
    ['admin', 'Admin'],
  ] as [string, Role][])('לאזור /%s נכנס רק מי שבתפקיד %s', (path, role) => {
    for (const other of ROLES) {
      expect(enters(path, other), `${other} → /${path}`).toBe(other === role);
    }
  });

  it('מי שנדחה מאזור נשלח לדף הבית שלו, לא נשאר תקוע', () => {
    roles = ['Parent'];
    const [guard] = area('admin').canActivate as CanActivateFn[];
    const result = TestBed.runInInjectionContext(() =>
      guard({} as ActivatedRouteSnapshot, { url: '/admin' } as RouterStateSnapshot),
    );

    expect(result).toBeInstanceOf(UrlTree);
  });

  it('כל מסכי המורה עוברים דרך בדיקת השלמת הפרופיל', () => {
    expect(area('app').canActivateChild).toEqual([profileSetupGuard]);
  });

  it('רק ארבעת האזורים המוגנים דורשים התחברות', () => {
    const guarded = routes.filter((r) => r.canActivate?.length).map((r) => r.path);

    expect(guarded).toEqual(['app', 'parent', 'student', 'admin']);
  });

  it('כל אזור מפנה מהכתובת הריקה למסך הראשון שלו, וזה מסך שקיים', () => {
    for (const path of ['app', 'parent', 'student', 'admin']) {
      const children = area(path).children!;
      const home = children.find((c) => c.path === '' && c.pathMatch === 'full');

      expect(home?.redirectTo, path).toBeTypeOf('string');
      expect(children.some((c) => c.path === home!.redirectTo)).toBe(true);
    }
  });

  it('כתובת לא מוכרת חוזרת לדף הבית', () => {
    expect(routes.at(-1)).toEqual({ path: '**', redirectTo: '' });
  });

  it('אין שתי כתובות זהות', () => {
    const urls = all.filter(({ route }) => route.redirectTo === undefined).map(({ url }) => url);

    expect(new Set(urls).size).toBe(urls.length);
  });

  it('לכל מסך יש כותרת, חוץ מדף הבית ומהמסגרות של האזורים', () => {
    const missing = all
      .filter(({ url, route }) => url !== '' && route.redirectTo === undefined && !route.children)
      .filter(({ route }) => !route.title)
      .map(({ url }) => url);

    expect(missing).toEqual([]);
  });

  it('כל מסך שנטען בעצלתיים נטען לרכיב אמיתי', async () => {
    const lazy = all.filter(({ route }) => route.loadComponent);
    expect(lazy.length).toBe(35);

    for (const { url, route } of lazy) {
      const component = (await route.loadComponent!()) as Type<unknown>;

      expect(component, url).toBeTypeOf('function');
      expect('ɵcmp' in component, url).toBe(true);
    }
  });
});
