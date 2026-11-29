/**
 * חשבון המנהל של הבדיקות. אין הרשמה למנהל: השרת יוצר אותו באתחול מ-Admin:Email ו-
 * Admin:Password, ולכן playwright.config.ts מעביר לשרת את אותם ערכים שהבדיקות מתחברות בהם.
 */
export const ADMIN = { email: 'admin@e2e.example', password: 'Secret123Admin' };
