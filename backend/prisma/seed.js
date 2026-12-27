const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function seedUser({
  email,
  displayName,
  occupationType,
  bio,
  cityId,
  areaId,
  minMonthly,
  maxMonthly,
  lifestyle,
  moveStart,
  moveEnd,
  freshnessUpdatedAt = new Date(),
  role = 'USER',
  password,
  schedules,
}) {
  const normalizedEmail = email.trim().toLowerCase();
  const now = new Date();
  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.user.upsert({
    where: { email: normalizedEmail },
    update: { role, emailVerifiedAt: now },
    create: {
      email: normalizedEmail,
      passwordHash,
      role,
      status: 'ACTIVE',
      emailVerifiedAt: now,
      profile: {
        create: {
          displayName,
          occupationType,
          bio,
          visibility: 'PUBLIC',
          onboardingCompletedAt: now,
          moveWindowStart: new Date(moveStart),
          moveWindowEnd: new Date(moveEnd),
          moveFlexibilityDays: 7,
          freshnessUpdatedAt,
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
        create: schedules || [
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
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || demoPassword;

  const aarav = await seedUser({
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

  const diya = await seedUser({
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

  await seedUser({
    email: 'kabir.demo@example.com',
    displayName: 'Kabir',
    occupationType: 'Data Analyst',
    bio: 'Night owl, loves cooking on weekends, occasional friends over.',
    cityId: 'Bengaluru',
    areaId: 'Koramangala',
    minMonthly: 10000,
    maxMonthly: 16000,
    lifestyle: [
      { category: 'Smoking', level: 'FLEXIBLE', value: 'yes' },
      { category: 'Cleanliness', level: 'FLEXIBLE', value: 'medium' },
      { category: 'Guests', level: 'PREFERRED', value: 'occasional' },
    ],
    moveStart: '2027-02-10',
    moveEnd: '2027-03-05',
    password: demoPassword,
    schedules: [
      {
        category: 'Sleep',
        startTime: new Date('2027-01-01T20:00:00.000Z'),
        endTime: new Date('2027-01-02T04:00:00.000Z'),
        dayPattern: 'WEEKDAYS',
        timezone: 'Asia/Kolkata',
        approximate: true,
      },
    ],
  });

  await seedUser({
    email: 'meera.demo@example.com',
    displayName: 'Meera',
    occupationType: 'Consultant',
    bio: 'Quiet homebody, vegetarian kitchen preferred, relocating to Bengaluru.',
    cityId: 'Bengaluru',
    areaId: 'Indiranagar',
    minMonthly: 14000,
    maxMonthly: 22000,
    lifestyle: [
      { category: 'Smoking', level: 'MUST', value: 'no' },
      { category: 'Cleanliness', level: 'MUST', value: 'high' },
      { category: 'Guests', level: 'PREFERRED', value: 'rare' },
    ],
    moveStart: '2027-02-01',
    moveEnd: '2027-02-15',
    password: demoPassword,
  });

  await seedUser({
    email: 'rohan.demo@example.com',
    displayName: 'Rohan',
    occupationType: 'Graduate Student',
    bio: 'Looking near Baner/Balewadi, flexible schedule, budget conscious.',
    cityId: 'Pune',
    areaId: 'Baner',
    minMonthly: 7000,
    maxMonthly: 12000,
    lifestyle: [
      { category: 'Smoking', level: 'PREFERRED', value: 'no' },
      { category: 'Cleanliness', level: 'FLEXIBLE', value: 'medium' },
    ],
    moveStart: '2027-03-01',
    moveEnd: '2027-03-20',
    freshnessUpdatedAt: new Date(Date.now() - 120 * 24 * 60 * 60 * 1000),
    password: demoPassword,
  });

  await seedUser({
    email: 'ananya.demo@example.com',
    displayName: 'Ananya',
    occupationType: 'Frontend Engineer',
    bio: 'Remote worker with a pet-friendly preference and morning workouts.',
    cityId: 'Bengaluru',
    areaId: 'HSR Layout',
    minMonthly: 15000,
    maxMonthly: 24000,
    lifestyle: [
      { category: 'Smoking', level: 'MUST', value: 'no' },
      { category: 'Cleanliness', level: 'PREFERRED', value: 'high' },
      { category: 'Pets', level: 'PREFERRED', value: 'yes' },
    ],
    moveStart: '2027-02-10',
    moveEnd: '2027-02-28',
    password: demoPassword,
  });

  await seedUser({
    email: 'mod.demo@example.com',
    displayName: 'Roommy Moderator',
    occupationType: 'Trust & Safety',
    bio: 'Moderation staff account.',
    cityId: 'Bengaluru',
    areaId: 'Indiranagar',
    minMonthly: 10000,
    maxMonthly: 15000,
    lifestyle: [],
    moveStart: '2027-02-01',
    moveEnd: '2027-02-28',
    role: 'MODERATOR',
    password: adminPassword,
  });

  await seedUser({
    email: 'admin.demo@example.com',
    displayName: 'Roommy Admin',
    occupationType: 'Platform Ops',
    bio: 'Administrator account.',
    cityId: 'Bengaluru',
    areaId: 'Indiranagar',
    minMonthly: 10000,
    maxMonthly: 15000,
    lifestyle: [],
    moveStart: '2027-02-01',
    moveEnd: '2027-02-28',
    role: 'ADMIN',
    password: adminPassword,
  });

  // Ensure a sample accepted connection + chat between Aarav and Diya for demo UX
  const existingConn = await prisma.connectionRequest.findFirst({
    where: {
      OR: [
        { senderId: aarav.id, recipientId: diya.id },
        { senderId: diya.id, recipientId: aarav.id },
      ],
    },
    include: { conversation: true },
  });

  if (!existingConn) {
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      const conn = await tx.connectionRequest.create({
        data: {
          senderId: aarav.id,
          recipientId: diya.id,
          status: 'ACCEPTED',
          expiresAt: new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000),
          decidedAt: now,
        },
      });
      const conv = await tx.conversation.create({
        data: {
          connectionId: conn.id,
          status: 'ACTIVE',
          lastMessageAt: now,
        },
      });
      await tx.conversationMember.createMany({
        data: [
          { conversationId: conv.id, userId: aarav.id, joinedAt: now },
          { conversationId: conv.id, userId: diya.id, joinedAt: now },
        ],
      });
      await tx.message.create({
        data: {
          conversationId: conv.id,
          senderId: aarav.id,
          body: 'Hi Diya! Looks like our Indiranagar timelines and routines line up well.',
          moderationStatus: 'VISIBLE',
          createdAt: now,
        },
      });
    });
  }

  console.log('Synthetic pilot seed completed (6 members + moderator + admin + demo chat).');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err.message);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
