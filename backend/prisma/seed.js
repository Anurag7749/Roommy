const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function seedUser({ email, displayName, occupationType, bio, cityId, areaId, minMonthly, maxMonthly, lifestyle, moveStart, moveEnd, role = 'USER', password }) {
  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      email,
      passwordHash,
      role,
      status: 'ACTIVE',
      profile: {
        create: {
          displayName,
          occupationType,
          bio,
          visibility: 'PUBLIC',
          moveWindowStart: new Date(moveStart),
          moveWindowEnd: new Date(moveEnd),
          moveFlexibilityDays: 7,
          freshnessUpdatedAt: new Date(),
        },
      },
      locationPreference: {
        create: {
          cityId,
          areaId,
          level: 'PREFERRED',
        },
      },
      budgetPreference: {
        create: {
          minMonthly,
          maxMonthly,
          currency: 'INR',
          period: 'MONTHLY',
          expenseAssumptions: 'Utilities split equally',
        },
      },
      lifestylePreferences: {
        create: lifestyle.map((item) => ({
          category: item.category,
          level: item.level,
          value: item.value,
        })),
      },
      schedules: {
        create: [
          {
            category: 'Sleep',
            startTime: new Date('2027-01-01T17:30:00.000Z'),
            endTime: new Date('2027-01-02T01:30:00.000Z'),
            dayPattern: 'WEEKDAYS',
            timezone: 'Asia/Kolkata',
            approximate: true,
          },
        ],
      },
    },
  });
  return user;
}

async function main() {
  const demoPassword = process.env.SEED_DEMO_PASSWORD || 'ChangeMe123!';
  await seedUser({
    email: 'aarav.demo@example.com',
    displayName: 'Aarav',
    occupationType: 'Software Engineer',
    bio: 'Early riser, tidy kitchen, prefers quiet weekday evenings.',
    cityId: 'Bengaluru',
    areaId: 'Indiranagar',
    minMonthly: 12000,
    maxMonthly: 18000,
    lifestyle: [
      { category: 'Smoking', level: 'MUST', value: 'no' },
      { category: 'Cleanliness', level: 'PREFERRED', value: 'high' },
    ],
    moveStart: '2027-02-01',
    moveEnd: '2027-02-20',
    password: demoPassword,
  });

  await seedUser({
    email: 'diya.demo@example.com',
    displayName: 'Diya',
    occupationType: 'Product Designer',
    bio: 'Hybrid worker looking for a calm shared flat near metro.',
    cityId: 'Bengaluru',
    areaId: 'Indiranagar',
    minMonthly: 13000,
    maxMonthly: 20000,
    lifestyle: [
      { category: 'Smoking', level: 'MUST', value: 'no' },
      { category: 'Cleanliness', level: 'PREFERRED', value: 'high' },
    ],
    moveStart: '2027-02-05',
    moveEnd: '2027-02-28',
    password: demoPassword,
  });

  console.log('Synthetic pilot seed completed.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err.message);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

