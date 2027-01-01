const prisma = require('../../lib/prisma');
const { notFound, conflict } = require('../../lib/errors');
const { recordAudit } = require('../../lib/audit');
const { emitToConversation } = require('../../realtime/socket');
const { getEmailDiagnostics, sendEmailNotification, maskEmail } = require('../../lib/notifications');

const REPORT_TRANSITIONS = Object.freeze({
  OPEN: ['REVIEWING', 'RESOLVED', 'DISMISSED'],
  REVIEWING: ['RESOLVED', 'DISMISSED'],
  RESOLVED: [],
  DISMISSED: [],
});

function canTransitionReport(fromStatus, toStatus) {
  if (!fromStatus) return true;
  const allowed = REPORT_TRANSITIONS[fromStatus] || [];
  return allowed.includes(toStatus);
}

async function enrichReports(items) {
  if (items.length === 0) return items;

  const userIds = new Set();
  const messageIds = new Set();
  const groupIds = new Set();

  for (const r of items) {
    userIds.add(r.reporterId);
    if (r.targetType === 'USER') userIds.add(r.targetId);
    if (r.targetType === 'MESSAGE') messageIds.add(r.targetId);
    if (r.targetType === 'GROUP') groupIds.add(r.targetId);
  }

  const [users, messages, groups] = await Promise.all([
    userIds.size > 0 && prisma.user?.findMany
      ? prisma.user.findMany({
          where: { id: { in: [...userIds] } },
          select: { id: true, profile: { select: { displayName: true } } },
        })
      : [],
    messageIds.size > 0 && prisma.message?.findMany
      ? prisma.message.findMany({
          where: { id: { in: [...messageIds] } },
          select: { id: true, body: true, moderationStatus: true, conversationId: true },
        })
      : [],
    groupIds.size > 0 && prisma.group?.findMany
      ? prisma.group.findMany({
          where: { id: { in: [...groupIds] } },
          select: { id: true, name: true, status: true },
        })
      : [],
  ]);

  const userMap = new Map(users.map((u) => [u.id, u.profile?.displayName || 'Unnamed user']));
  const msgMap = new Map(messages.map((m) => [m.id, m]));
  const groupMap = new Map(groups.map((g) => [g.id, g]));

  return items.map((r) => {
    let targetSummary = null;
    if (r.targetType === 'USER') {
      targetSummary = userMap.get(r.targetId) || 'Unknown user';
    } else if (r.targetType === 'GROUP') {
      const g = groupMap.get(r.targetId);
      targetSummary = g ? `${g.name} (${g.status})` : 'Unknown group';
    } else if (r.targetType === 'MESSAGE') {
      const m = msgMap.get(r.targetId);
      targetSummary = m
        ? `${m.moderationStatus === 'REMOVED' ? '[Removed]' : m.body.slice(0, 120)} (${m.moderationStatus})`
        : 'Message not found';
    }
    return {
      ...r,
      reporterName: userMap.get(r.reporterId) || 'Unknown user',
      targetSummary,
    };
  });
}

async function listReportsQueue(actorId, { status, page = 1, limit = 20 }) {
  const where = status ? { status } : {};
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    prisma.report.findMany({
      where,
      select: {
        id: true,
        reporterId: true,
        targetType: true,
        targetId: true,
        category: true,
        details: true,
        status: true,
        resolutionNote: true,
        createdAt: true,
        resolvedAt: true,
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.report.count({ where }),
  ]);

  const enriched = await enrichReports(items);

  await recordAudit({
    actorId,
    action: 'ADMIN_REPORTS_VIEWED',
    resourceType: 'REPORT_QUEUE',
    outcome: 'SUCCESS',
    metadata: { status: status || 'ALL', page, count: items.length },
  });

  return {
    items: enriched,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function applyReportAction(actorId, reportId, { status, resolutionNote, messageModerationStatus }) {
  const now = new Date();
  let moderatedConversation = null;

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.report.findUnique({ where: { id: reportId } });
    if (!existing) {
      throw notFound('Report not found');
    }
    if (!canTransitionReport(existing.status, status)) {
      throw conflict(`Cannot transition report from ${existing.status} to ${status}`);
    }

    const report = await tx.report.update({
      where: { id: reportId },
      data: {
        status,
        resolutionNote: resolutionNote !== undefined ? resolutionNote : existing.resolutionNote,
        resolvedAt: status === 'RESOLVED' || status === 'DISMISSED' ? now : existing.resolvedAt,
      },
    });

    if (existing.targetType === 'MESSAGE' && messageModerationStatus) {
      await tx.message.updateMany({
        where: { id: existing.targetId },
        data: { moderationStatus: messageModerationStatus },
      });
      if (tx.message.findUnique) {
        const msg = await tx.message.findUnique({
          where: { id: existing.targetId },
          select: { id: true, conversationId: true },
        });
        if (msg) {
          moderatedConversation = {
            conversationId: msg.conversationId,
            messageId: msg.id,
            moderationStatus: messageModerationStatus,
          };
        }
      }
    }

    await recordAudit(
      {
        actorId,
        action: `REPORT_${status}`,
        resourceType: 'REPORT',
        resourceId: reportId,
        outcome: 'SUCCESS',
        metadata: {
          targetType: existing.targetType,
          targetId: existing.targetId,
          messageModerationStatus: messageModerationStatus || null,
        },
      },
      tx,
    );

    return report;
  });

  if (moderatedConversation) {
    emitToConversation(moderatedConversation.conversationId, 'message:moderated', moderatedConversation);
  }

  return { report: updated };
}

async function listAuditLogs(actorId, { page = 1, limit = 50, action, resourceType }) {
  const skip = (page - 1) * limit;
  const where = {
    ...(action ? { action } : {}),
    ...(resourceType ? { resourceType } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { timestamp: 'desc' },
      skip,
      take: limit,
    }),
    prisma.auditLog.count({ where }),
  ]);

  if (actorId) {
    await recordAudit({
      actorId,
      action: 'ADMIN_AUDIT_LOGS_VIEWED',
      resourceType: 'AUDIT_LOG',
      outcome: 'SUCCESS',
      metadata: { page, count: items.length, action: action || null, resourceType: resourceType || null },
    });
  }

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function listVerificationRecords(actorId, { userId, type, status, page = 1, limit = 50 }) {
  const skip = (page - 1) * limit;
  const where = {
    ...(userId ? { userId } : {}),
    ...(type ? { type } : {}),
    ...(status ? { status } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.verificationRecord.findMany({
      where,
      select: {
        id: true,
        userId: true,
        type: true,
        status: true,
        providerRef: true,
        checkedAt: true,
        completedAt: true,
        expiresAt: true,
        createdAt: true,
      },
      orderBy: { checkedAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.verificationRecord.count({ where }),
  ]);

  await recordAudit({
    actorId,
    action: 'ADMIN_VERIFICATION_RECORDS_VIEWED',
    resourceType: 'VERIFICATION_RECORD',
    outcome: 'SUCCESS',
    metadata: { filteredUserId: userId || null, type: type || null, status: status || null, page, count: items.length },
  });

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function getAdminEmailDiagnostics(actorId, { checkTransport = false } = {}) {
  const diagnostics = await getEmailDiagnostics({ checkTransport });

  await recordAudit({
    actorId,
    action: 'ADMIN_EMAIL_DIAGNOSTICS_VIEWED',
    resourceType: 'EMAIL_SERVICE',
    outcome: 'SUCCESS',
    metadata: {
      provider: diagnostics.provider,
      configured: diagnostics.configured,
      checkTransport: Boolean(checkTransport),
      transportOk: diagnostics.transport ? diagnostics.transport.ok : null,
    },
  });

  return { email: diagnostics };
}

async function sendAdminTestEmail(actorId, { to }) {
  const delivery = await sendEmailNotification({
    userId: actorId,
    to,
    template: 'test_email',
    metadata: { checkedAt: new Date().toISOString() },
  });

  await recordAudit({
    actorId,
    action: 'ADMIN_EMAIL_TEST_SENT',
    resourceType: 'EMAIL_SERVICE',
    outcome: delivery.sent ? 'SUCCESS' : 'FAILURE',
    metadata: {
      provider: delivery.provider,
      status: delivery.status,
      category: delivery.category || null,
      maskedRecipient: maskEmail(to),
    },
  });

  return {
    sent: Boolean(delivery.sent),
    status: delivery.status,
    category: delivery.category || null,
    provider: delivery.provider,
    maskedRecipient: maskEmail(to),
    message: delivery.sent
      ? 'Test email was accepted by the SMTP provider. Check the recipient inbox (including spam/junk).'
      : `Test email was not sent (${delivery.category || delivery.status}).`,
  };
}

module.exports = {
  REPORT_TRANSITIONS,
  canTransitionReport,
  listReportsQueue,
  applyReportAction,
  listAuditLogs,
  listVerificationRecords,
  getAdminEmailDiagnostics,
  sendAdminTestEmail,
};
