const prisma = require('../../lib/prisma');
const { notFound, badRequest, forbidden } = require('../../lib/errors');
const { hasBlockBetween } = require('../../lib/blocks');
const { compareSchedules } = require('./scheduleCompatibility');

async function touchFreshness(userId) {
  await prisma.userProfile
    .updateMany({
      where: { userId },
      data: { freshnessUpdatedAt: new Date() },
    })
    .catch(() => undefined);
}

async function listMySchedules(userId) {
  return prisma.schedule.findMany({
    where: { userId },
    orderBy: { startTime: 'asc' },
  });
}

async function createSchedule(userId, data) {
  const created = await prisma.schedule.create({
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
  await touchFreshness(userId);
  return created;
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

  const updated = await prisma.schedule.update({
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
  await touchFreshness(userId);
  return updated;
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
  await touchFreshness(userId);

  return { deleted: true };
}

async function compareWithPeer(currentUserId, peerId) {
  if (currentUserId === peerId) {
    throw badRequest('Select another member to compare schedules.');
  }
  if (await hasBlockBetween(currentUserId, peerId)) {
    throw notFound('Member not available for schedule comparison');
  }

  const [me, peer, acceptedConn] = await Promise.all([
    prisma.user.findUnique({
      where: { id: currentUserId },
      include: { schedules: true },
    }),
    prisma.user.findUnique({
      where: { id: peerId },
      include: {
        profile: { select: { displayName: true, visibility: true, scheduleVisibility: true, onboardingCompletedAt: true } },
        schedules: true,
      },
    }),
    prisma.connectionRequest.findFirst({
      where: {
        OR: [
          { senderId: currentUserId, recipientId: peerId },
          { senderId: peerId, recipientId: currentUserId },
        ],
        status: 'ACCEPTED',
      },
      select: { id: true },
    }),
  ]);

  if (!peer || peer.status !== 'ACTIVE' || !peer.profile || !peer.profile.onboardingCompletedAt) {
    throw notFound('Member not found');
  }
  if (peer.profile.visibility !== 'PUBLIC' && !acceptedConn) {
    throw notFound('Member not found');
  }
  const peerSchedVis = peer.profile.scheduleVisibility || 'SUMMARY';
  if (peerSchedVis === 'HIDDEN') {
    throw forbidden('This member has chosen to keep their schedule private.');
  }
  if (peerSchedVis === 'CONNECTIONS' && !acceptedConn) {
    throw forbidden('Schedule comparison is visible only to accepted connections.');
  }

  const displayTimezone = me?.schedules?.[0]?.timezone || 'Asia/Kolkata';
  const comparison = compareSchedules(me?.schedules || [], peer.schedules || [], {
    displayTimezone,
  });

  return {
    peer: {
      userId: peer.id,
      displayName: peer.profile.displayName || 'ROOMMY Member',
      scheduleVisibility: peerSchedVis,
      blockCount: peer.schedules.length,
    },
    comparison,
  };
}

module.exports = {
  listMySchedules,
  createSchedule,
  updateSchedule,
  deleteSchedule,
  compareWithPeer,
};
