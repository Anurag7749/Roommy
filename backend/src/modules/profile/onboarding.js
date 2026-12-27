const REQUIRED_LIFESTYLE_CHECKS = [
  {
    key: 'cleanliness',
    label: 'Cleanliness preference',
    match: (cat) => cat.includes('clean'),
  },
  {
    key: 'food',
    label: 'Food habits',
    match: (cat) => cat.includes('food') || cat.includes('cook') || cat.includes('diet') || cat.includes('veg'),
  },
  {
    key: 'smoking',
    label: 'Smoking preference',
    match: (cat) => cat.includes('smok'),
  },
  {
    key: 'drinking',
    label: 'Drinking preference',
    match: (cat) => cat.includes('drink') || cat.includes('alcohol'),
  },
];

function extractLifestyleValueText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object' && !Array.isArray(value) && 'choice' in value) {
    return typeof value.choice === 'string' ? value.choice.trim() : '';
  }
  return String(value).trim();
}

/**
 * Evaluates whether a user has provided every required onboarding field.
 * Existing users whose profile already has `onboardingCompletedAt` set are
 * considered complete so they are never forced through onboarding again.
 */
function getOnboardingStatus(user) {
  const profile = user?.profile || null;
  const lifestyle = Array.isArray(user?.lifestylePreferences) ? user.lifestylePreferences : [];
  const schedules = Array.isArray(user?.schedules) ? user.schedules : [];
  const consents = Array.isArray(user?.consentRecords) ? user.consentRecords : [];

  const hasAge18 =
    consents.length === 0
      ? Boolean(profile?.onboardingCompletedAt)
      : consents.some((c) => c.purpose === 'ELIGIBILITY_18_PLUS' && c.status === 'GRANTED');

  const hasDisplayName = Boolean(profile?.displayName && profile.displayName.trim().length >= 2);
  const hasLocation = Boolean(user?.locationPreference?.cityId && user.locationPreference.cityId.trim().length >= 1);
  const hasBudget = Boolean(
    user?.budgetPreference &&
      (user.budgetPreference.minMonthly !== null || user.budgetPreference.maxMonthly !== null),
  );
  const hasMoveInDate = Boolean(profile?.moveWindowStart);
  const hasSleepSchedule = schedules.length >= 1;

  const hasLifestyleCategory = (matcher) =>
    lifestyle.some((item) => {
      const cat = String(item.category || '').trim().toLowerCase();
      return matcher(cat) && extractLifestyleValueText(item.value).length > 0;
    });

  const checklist = [
    { key: 'displayName', label: 'Full name / display name', done: hasDisplayName },
    { key: 'age18', label: 'Age confirmation (18+)', done: hasAge18 },
    { key: 'location', label: 'Preferred city / location', done: hasLocation },
    { key: 'budget', label: 'Monthly budget range', done: hasBudget },
    { key: 'moveInDate', label: 'Expected move-in date', done: hasMoveInDate },
    ...REQUIRED_LIFESTYLE_CHECKS.map((check) => ({
      key: check.key,
      label: check.label,
      done: hasLifestyleCategory(check.match),
    })),
    { key: 'sleepSchedule', label: 'Sleep / daily schedule', done: hasSleepSchedule },
  ];

  const missingFields = checklist.filter((item) => !item.done).map((item) => item.label);
  const completedCount = checklist.filter((item) => item.done).length;
  const completionPercentage = Math.round((completedCount / checklist.length) * 100);
  const completed = Boolean(profile?.onboardingCompletedAt);

  return {
    completed,
    readyToComplete: missingFields.length === 0,
    onboardingCompletedAt: profile?.onboardingCompletedAt || null,
    missingFields,
    completionPercentage,
    checklist,
  };
}

module.exports = {
  REQUIRED_LIFESTYLE_CHECKS,
  getOnboardingStatus,
};
