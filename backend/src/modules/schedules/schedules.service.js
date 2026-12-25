const prisma = require('../../lib/prisma');
const { notFound, badRequest } = require('../../lib/errors');

async function listMySchedules(userId) {
  return prisma.schedule.findMany({
    where: { userId },
    orderBy: { startTime: 'asc' },
  });
}

async function createSchedule(userId, data) {
  return prisma.schedule.create({
    data: {
      userId,
      category: data.category,
      startTime: new Date(data.startTime),
      endTime: new Date(data.endTime),
      dayPattern: data.dayPattern ?? null,
      timezone: data.timezone || 'Asia/Kolkata',
      approximate: Boolean(data.approximate),
    },
  });
}

async function updateSchedule(userId, scheduleId, data) {
  const existing = await prisma.schedule.findFirst({
    where: { id: scheduleId, userId },
  });

  if (!existing) {
    throw notFound('Schedule not found');
  }

  const nextStart = data.startTime ? new Date(data.startTime) : existing.startTime;
  const nextEnd = data.endTime ? new Date(data.endTime) : existing.endTime;

  if (nextEnd <= nextStart) {
    throw badRequest('endTime must be after startTime');
  }

  return prisma.schedule.update({
    where: { id: scheduleId },
    data: {
      ...(data.category !== undefined ? { category: data.category } : {}),
      ...(data.startTime !== undefined ? { startTime: nextStart } : {}),
      ...(data.endTime !== undefined ? { endTime: nextEnd } : {}),
      ...(data.dayPattern !== undefined ? { dayPattern: data.dayPattern } : {}),
      ...(data.timezone !== undefined ? { timezone: data.timezone } : {}),
      ...(data.approximate !== undefined ? { approximate: data.approximate } : {}),
    },
  });
}

async function deleteSchedule(userId, scheduleId) {
  const existing = await prisma.schedule.findFirst({
    where: { id: scheduleId, userId },
  });

  if (!existing) {
    throw notFound('Schedule not found');
  }

  await prisma.schedule.delete({
    where: { id: scheduleId },
  });

  return { deleted: true };
}

module.exports = { listMySchedules, createSchedule, updateSchedule, deleteSchedule };
