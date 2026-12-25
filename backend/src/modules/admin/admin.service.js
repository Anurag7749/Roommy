const prisma = require('../../lib/prisma');
const { notFound } = require('../../lib/errors');
const { recordAudit } = require('../../lib/audit');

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

  await recordAudit({
    actorId,
    action: 'ADMIN_REPORTS_VIEWED',
    resourceType: 'REPORT_QUEUE',
    outcome: 'SUCCESS',
    metadata: { status: status || 'ALL', page, count: items.length },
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

async function applyReportAction(actorId, reportId, { status, resolutionNote, messageModerationStatus }) {
  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.report.findUnique({ where: { id: reportId } });
    if (!existing) {
      throw notFound('Report not found');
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

  return { report: updated };
}

async function listAuditLogs({ page = 1, limit = 50 }) {
  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      orderBy: { timestamp: 'desc' },
      skip,
      take: limit,
    }),
    prisma.auditLog.count(),
  ]);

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

module.exports = {
  listReportsQueue,
  applyReportAction,
  listAuditLogs,
};

