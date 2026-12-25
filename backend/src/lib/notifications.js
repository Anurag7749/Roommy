const logger = require('./logger');

/**
 * Provider-agnostic notification adapter (TRD §1.1 & §16).
 * Defaults to a non-sending log adapter so local/test runs never leak credentials
 * or send real messages. Swap via NOTIFICATION_PROVIDER in production.
 */
async function sendEmailNotification({ userId, template, metadata = {} }) {
  const provider = process.env.NOTIFICATION_PROVIDER || 'log';
  if (provider === 'log') {
    logger.info({ userId, template, provider, hasMetadata: Object.keys(metadata).length > 0 }, 'notification_email_queued');
    return { queued: true, provider: 'log' };
  }
  throw new Error(`Unsupported NOTIFICATION_PROVIDER: ${provider}`);
}

async function sendSmsNotification({ userId, template, metadata = {} }) {
  const provider = process.env.NOTIFICATION_PROVIDER || 'log';
  if (provider === 'log') {
    logger.info({ userId, template, provider, hasMetadata: Object.keys(metadata).length > 0 }, 'notification_sms_queued');
    return { queued: true, provider: 'log' };
  }
  throw new Error(`Unsupported NOTIFICATION_PROVIDER: ${provider}`);
}

module.exports = {
  sendEmailNotification,
  sendSmsNotification,
};

