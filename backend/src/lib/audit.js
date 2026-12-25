const prisma = require('./prisma');
const logger = require('./logger');

async function recordAudit({ actorId = null, action, resourceType, resourceId = null, outcome = 'SUCCESS', metadata = null }, tx = prisma) {
  try {
    return await tx.auditLog.create({
      data: {
        actorId,
        action,
        resourceType,
        resourceId: resourceId ? String(resourceId) : null,
        outcome,
        metadata: metadata || undefined,
      },
    });
  } catch (err) {
    logger.error({ action, resourceType, err: { message: err?.message } }, 'audit_log_failed');
    return null;
  }
}

module.exports = { recordAudit };

