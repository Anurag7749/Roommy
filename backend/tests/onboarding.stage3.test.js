import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const prisma = require('../src/lib/prisma');
const { requireOnboardingComplete } = require('../src/middleware/auth');
const { getOnboardingStatus } = require('../src/modules/profile/onboarding');
const { completeOnboarding, updateMyProfile } = require('../src/modules/profile/profile.service');
const { isSufficientlyComplete, toSafeCandidatePreview } = require('../src/modules/matching/matching.service');
const { register } = require('../src/modules/auth/auth.service');

const COMPLETE_USER = {
  id: 'u-complete',
  status: 'ACTIVE',
  profile: {
    displayName: 'Meera',
    visibility: 'PUBLIC',
    avatarUrl: 'https://lh3.googleusercontent.com/a/meera.png',
    showAvatar: false,
    onboardingCompletedAt: null,
    moveWindowStart: new Date('2027-02-01T00:00:00.000Z'),
  },
  consentRecords: [{ purpose: 'ELIGIBILITY_18_PLUS', status: 'GRANTED' }],
  locationPreference: { cityId: 'Bengaluru', areaId: 'Indiranagar', level: 'PREFERRED' },
  budgetPreference: { minMonthly: 12000, maxMonthly: 18000, currency: 'INR' },
  lifestylePreferences: [
    { category: 'Cleanliness', value: 'high' },
    { category: 'Food habits', value: 'vegetarian' },
    { category: 'Smoking', value: { choice: 'no', private: true } },
    { category: 'Drinking', value: 'no' },
  ],
  schedules: [{ id: 's-1', category: 'Sleep' }],
};

describe('Stage 3: Mandatory profile completion & onboarding privacy', () => {
  const prevProvider = process.env.NOTIFICATION_PROVIDER;

  beforeEach(() => {
    process.env.NOTIFICATION_PROVIDER = 'log';
    vi.restoreAllMocks();
  });

  afterEach(() => {
    if (prevProvider === undefined) delete process.env.NOTIFICATION_PROVIDER;
    else process.env.NOTIFICATION_PROVIDER = prevProvider;
  });

  it('defaults newly registered profiles to HIDDEN, showAvatar=false, onboardingCompletedAt=null', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(null);
    let capturedData = null;
    const tx = {
      user: {
        create: vi.fn(async ({ data }) => {
          capturedData = data;
          return {
            id: 'u-new',
            email: data.email,
            phone: null,
            role: 'USER',
            status: 'ACTIVE',
            passwordHash: data.passwordHash,
            emailVerifiedAt: null,
            createdAt: new Date(),
            profile: { onboardingCompletedAt: null, visibility: 'HIDDEN' },
          };
        }),
      },
      consentRecord: { createMany: vi.fn().mockResolvedValue({ count: 3 }) },
      verificationRecord: { create: vi.fn().mockResolvedValue({}) },
      emailVerification: { create: vi.fn().mockResolvedValue({}) },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) => fn(tx));

    const res = await register({
      email: 'newbie@example.com',
      password: 'Password123!',
      acceptTerms: true,
      acceptPrivacy: true,
      confirmAge18: true,
    });

    expect(capturedData.profile.create.visibility).toBe('HIDDEN');
    expect(capturedData.profile.create.showAvatar).toBe(false);
    expect(capturedData.profile.create.onboardingCompletedAt).toBeNull();
    expect(res.user.onboardingCompleted).toBe(false);
  });

  it('reports every missing required onboarding field accurately', () => {
    const empty = {
      profile: { displayName: null, onboardingCompletedAt: null, moveWindowStart: null },
      consentRecords: [],
      locationPreference: null,
      budgetPreference: null,
      lifestylePreferences: [],
      schedules: [],
    };
    const status = getOnboardingStatus(empty);
    expect(status.completed).toBe(false);
    expect(status.readyToComplete).toBe(false);
    expect(status.missingFields).toEqual(
      expect.arrayContaining([
        'Full name / display name',
        'Age confirmation (18+)',
        'Preferred city / location',
        'Monthly budget range',
        'Expected move-in date',
        'Cleanliness preference',
        'Food habits',
        'Smoking preference',
        'Drinking preference',
        'Sleep / daily schedule',
      ]),
    );

    const ready = getOnboardingStatus(COMPLETE_USER);
    expect(ready.readyToComplete).toBe(true);
    expect(ready.missingFields).toEqual([]);
    expect(ready.completionPercentage).toBe(100);
  });

  it('rejects completeOnboarding when any required field is missing (400)', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      ...COMPLETE_USER,
      profile: { ...COMPLETE_USER.profile, displayName: null },
    });

    await expect(completeOnboarding('u-complete', { visibility: 'PUBLIC' })).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
    });
  });

  it('prevents setting visibility=PUBLIC before onboarding is completed', async () => {
    const tx = {
      user: { findUnique: vi.fn().mockResolvedValue({ status: 'ACTIVE' }) },
      userProfile: {
        findUnique: vi.fn().mockResolvedValue({ onboardingCompletedAt: null }),
        upsert: vi.fn(),
      },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) => fn(tx));

    await expect(updateMyProfile('u-incomplete', { visibility: 'PUBLIC' })).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
    });
    expect(tx.userProfile.upsert).not.toHaveBeenCalled();
  });

  it('blocks incomplete users in requireOnboardingComplete middleware (403)', () => {
    let blockedErr = null;
    requireOnboardingComplete({ user: { id: 'u-1', onboardingCompleted: false } }, {}, (err) => {
      blockedErr = err;
    });
    expect(blockedErr).toMatchObject({ status: 403, code: 'FORBIDDEN' });

    let allowedErr = undefined;
    requireOnboardingComplete({ user: { id: 'u-2', onboardingCompleted: true } }, {}, (err) => {
      allowedErr = err;
    });
    expect(allowedErr).toBeUndefined();
  });

  it('excludes incomplete profiles from matching and hides avatarUrl unless showAvatar=true', () => {
    expect(isSufficientlyComplete(COMPLETE_USER)).toBe(false);

    const published = {
      ...COMPLETE_USER,
      profile: { ...COMPLETE_USER.profile, onboardingCompletedAt: new Date(), visibility: 'PUBLIC' },
    };
    expect(isSufficientlyComplete(published)).toBe(true);
    expect(toSafeCandidatePreview(published).avatarUrl).toBeNull();

    const withPhoto = {
      ...published,
      profile: { ...published.profile, showAvatar: true },
    };
    expect(toSafeCandidatePreview(withPhoto).avatarUrl).toBe('https://lh3.googleusercontent.com/a/meera.png');
  });

  it('completes onboarding and preserves HIDDEN default visibility unless opted into PUBLIC', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(COMPLETE_USER);
    const tx = {
      userProfile: {
        upsert: vi.fn().mockResolvedValue({
          ...COMPLETE_USER.profile,
          visibility: 'HIDDEN',
          showAvatar: false,
          onboardingCompletedAt: new Date(),
        }),
      },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (fn) => fn(tx));

    const res = await completeOnboarding('u-complete', {});
    expect(res.onboarding.completed).toBe(true);
    expect(res.profile.visibility).toBe('HIDDEN');
    expect(res.profile.showAvatar).toBe(false);
  });
});
