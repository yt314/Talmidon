import type { Browser, Locator, Page } from '@playwright/test';
import { ADMIN } from './accounts';
import { seedPractice, type Practice } from './seed';
import { dialog, expect, signIn, test, toast } from './support';

/**
 * המנהל נועל חשבון מורה ומשחרר אותו. זו הפעולה היחידה של המנהל שמשנה גישה של מישהי
 * אחרת, ולכן הבדיקה עוברת דרך שני הצדדים: הנעילה נראית ברשימה, והמורה באמת לא
 * מצליחה להתחבר — ואחרי השחרור היא מצליחה שוב.
 */
test.describe.configure({ mode: 'serial' });

let practice: Practice;
let admin: Page;

test.beforeAll(async ({ browser }) => {
  practice = await seedPractice();
  admin = await (await browser.newContext()).newPage();
  await signIn(admin, ADMIN.email, ADMIN.password);
  await expect(admin).toHaveURL(/\/admin\/teachers/);
});

test.afterAll(async () => {
  await admin.context().close();
});

const teacherRow = (): Locator => admin.locator('tr', { hasText: practice.teacher.email });

/** ניסיון התחברות של המורה, בדפדפן נפרד משל המנהל. */
async function teacherSignsIn(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, practice.teacher.email, practice.password);
  return page;
}

test('המורה מופיעה ברשימת המורות כפעילה', async () => {
  await expect(teacherRow()).toBeVisible();
  await expect(teacherRow().locator('.p-tag', { hasText: 'פעיל' })).toBeVisible();
});

test('המנהל נועל את החשבון', async () => {
  await teacherRow().getByRole('button', { name: 'נעל חשבון' }).click();
  const confirm = dialog(admin, 'נעילת חשבון מורה');
  // השאלה נוקבת בשם, כדי שלא יינעל בטעות חשבון של מורה אחרת
  await expect(confirm).toContainText(practice.teacher.name);
  await confirm.getByRole('button', { name: 'נעל' }).click();

  await expect(toast(admin, 'החשבון ננעל')).toBeVisible();
  await expect(teacherRow().locator('.p-tag', { hasText: 'נעול' })).toBeVisible();
});

test('המורה הנעולה לא מצליחה להתחבר', async ({ browser }) => {
  const page = await teacherSignsIn(browser);
  await expect(page.getByText('החשבון נעול')).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
  await page.context().close();
});

test('המנהל משחרר את הנעילה, והמורה מתחברת שוב', async ({ browser }) => {
  await teacherRow().getByRole('button', { name: 'שחרר נעילה' }).click();
  await dialog(admin, 'שחרור נעילה').getByRole('button', { name: 'שחרר' }).click();

  await expect(toast(admin, 'הנעילה שוחררה')).toBeVisible();
  await expect(teacherRow().locator('.p-tag', { hasText: 'פעיל' })).toBeVisible();

  const page = await teacherSignsIn(browser);
  // המורה עוד לא השלימה את הפרופיל, ולכן הכניסה מגיעה למסך ההשלמה
  await expect(page).toHaveURL(/\/app\/setup/);
  await page.context().close();
});
