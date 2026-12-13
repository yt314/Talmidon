import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { TeacherProfileService } from '../profile/profile.service';
import { ProfileSetupService } from './profile-setup.service';

describe('ProfileSetupService', () => {
  let service: ProfileSetupService;
  const getMyProfile = vi.fn();

  beforeEach(() => {
    getMyProfile.mockReset();
    TestBed.configureTestingModule({
      providers: [{ provide: TeacherProfileService, useValue: { getMyProfile } }],
    });
    service = TestBed.inject(ProfileSetupService);
  });

  it('בהתחלה אינו יודע, ואינו מציג באנר', () => {
    expect(service.isComplete()).toBeNull();
    expect(service.needsSetup()).toBe(false);
    expect(service.wasSkipped()).toBe(false);
    expect(service.bannerHidden()).toBe(false);
  });

  it.each([
    [false, true],
    [true, false],
  ])('לומד מהפרופיל (מלא: %s, צריך הקמה: %s)', (complete, needsSetup) => {
    getMyProfile.mockReturnValue(of({ isProfileComplete: complete }));

    service.load().subscribe();

    expect(service.isComplete()).toBe(complete);
    expect(service.needsSetup()).toBe(needsSetup);
  });

  it('מסמן את הפרופיל כמלא מיד, בלי לשאול את השרת', () => {
    service.setComplete(false);

    service.markComplete();

    expect(service.needsSetup()).toBe(false);
    expect(getMyProfile).not.toHaveBeenCalled();
  });

  it('אחרי התנתקות מתחיל מחדש למשתמשת הבאה', () => {
    service.setComplete(false);
    service.skip();
    service.dismissBanner();

    service.reset();

    expect(service.isComplete()).toBeNull();
    expect(service.wasSkipped()).toBe(false);
    expect(service.bannerHidden()).toBe(false);
  });
});
