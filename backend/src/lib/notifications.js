const nodemailer = require('nodemailer');
const logger = require('./logger');
const { buildEmailContent } = require('./emailTemplates');

const TRANSIENT_ERROR_CODES = new Set(['ETIMEDOUT', 'ECONNRESET', 'ECONNECTION', 'ESOCKET', 'EAI_AGAIN']);

let cachedTransporter = null;
let cachedConfigKey = null;

function maskEmail(email) {
  if (typeof email !== 'string') return '';
  const trimmed = email.trim().toLowerCase();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0) return '***';
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  if (local.length <= 2) {
    return `${local[0]}***@${domain}`;
  }
  return `${local.slice(0, 2)}***@${domain}`;
}

function getSmtpConfig() {
  const host = (process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secureEnv = (process.env.SMTP_SECURE || '').trim().toLowerCase();
  const secure = secureEnv === 'true' || secureEnv === '1' || port === 465;
  const user = (process.env.SMTP_USER || '').trim();
  const rawPass = process.env.SMTP_PASS || '';
  const isGmailSpacedAppPassword =
    host.toLowerCase() === 'smtp.gmail.com' &&
    /^[A-Za-z]{4}(?:\s+[A-Za-z]{4}){3}$/.test(rawPass.trim());
  const pass = isGmailSpacedAppPassword ? rawPass.replace(/\s+/g, '') : rawPass;
  const fromEmail = (process.env.EMAIL_FROM || user || '').trim();
  const fromName = (process.env.EMAIL_FROM_NAME || 'ROOMMY').trim().replace(/[\r\n"]/g, '');
  const timeoutMs = Number(process.env.SMTP_TIMEOUT_MS || 15000);
  const rejectUnauthorized = (process.env.SMTP_TLS_REJECT_UNAUTHORIZED || 'true').trim().toLowerCase() !== 'false';

  const missingVars = [];
  if (!host) missingVars.push('SMTP_HOST');
  if (!Number.isFinite(port) || port <= 0) missingVars.push('SMTP_PORT');
  if (!fromEmail || !fromEmail.includes('@')) missingVars.push('EMAIL_FROM');
  if ((user && !pass) || (!user && pass)) {
    missingVars.push(user ? 'SMTP_PASS' : 'SMTP_USER');
  }

  return {
    host,
    port,
    secure,
    user,
    pass,
    fromEmail,
    fromName,
    timeoutMs,
    rejectUnauthorized,
    missingVars,
    configured: missingVars.length === 0,
  };
}

function getEmailProviderStatus() {
  const provider = (process.env.NOTIFICATION_PROVIDER || 'log').trim().toLowerCase();
  if (provider === 'smtp') {
    const smtp = getSmtpConfig();
    return {
      provider: 'smtp',
      configured: smtp.configured,
      missingVars: smtp.missingVars,
    };
  }
  if (provider === 'log') {
    const hasSmtpVars = Boolean(
      (process.env.SMTP_HOST || '').trim() ||
        (process.env.SMTP_USER || '').trim() ||
        (process.env.EMAIL_FROM || '').trim(),
    );
    return {
      provider: 'log',
      configured: false,
      missingVars: ['NOTIFICATION_PROVIDER=smtp', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'EMAIL_FROM'].filter((v) => {
        if (v === 'NOTIFICATION_PROVIDER=smtp') return true;
        return !(process.env[v] || '').trim();
      }),
      hint: hasSmtpVars
        ? 'SMTP variables are set in the environment, but NOTIFICATION_PROVIDER is still "log". Set NOTIFICATION_PROVIDER=smtp and restart the backend.'
        : null,
    };
  }
  return {
    provider,
    configured: false,
    missingVars: ['Valid NOTIFICATION_PROVIDER (smtp)'],
  };
}

function getTransporter(smtp) {
  const configKey = JSON.stringify({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    user: smtp.user,
    passLen: smtp.pass.length,
    fromEmail: smtp.fromEmail,
    timeoutMs: smtp.timeoutMs,
    rejectUnauthorized: smtp.rejectUnauthorized,
  });

  if (!cachedTransporter || cachedConfigKey !== configKey) {
    const options = {
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      connectionTimeout: Math.min(smtp.timeoutMs, 10000),
      greetingTimeout: Math.min(smtp.timeoutMs, 10000),
      socketTimeout: smtp.timeoutMs,
      tls: {
        rejectUnauthorized: smtp.rejectUnauthorized,
      },
    };
    if (smtp.user && smtp.pass) {
      options.auth = {
        user: smtp.user,
        pass: smtp.pass,
      };
    }
    cachedTransporter = nodemailer.createTransport(options);
    cachedConfigKey = configKey;
  }

  return cachedTransporter;
}

function resetTransporterForTesting() {
  if (cachedTransporter && typeof cachedTransporter.close === 'function') {
    try {
      cachedTransporter.close();
    } catch {
      // ignore close errors during test cleanup
    }
  }
  cachedTransporter = null;
  cachedConfigKey = null;
}

function sanitizeDeliveryError(err) {
  if (!err) return 'UNKNOWN_DELIVERY_ERROR';
  const code = err.code ? String(err.code) : '';
  const responseCode = err.responseCode ? String(err.responseCode) : '';
  if (code && responseCode) return `${code}_${responseCode}`.slice(0, 80);
  if (code) return code.slice(0, 80);
  if (responseCode) return `SMTP_${responseCode}`.slice(0, 80);
  if (err.name) return String(err.name).slice(0, 80);
  return 'DELIVERY_FAILED';
}

function classifyDeliveryError(err) {
  if (!err) return 'DELIVERY_FAILED';
  const code = String(err.code || '').toUpperCase();
  const responseCode = Number(err.responseCode || 0);
  const command = String(err.command || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();

  if (code === 'EAUTH' || responseCode === 535 || responseCode === 534 || responseCode === 530) {
    return 'AUTH_FAILED';
  }
  if (code === 'ETIMEDOUT' || msg.includes('timeout')) {
    return 'TIMEOUT';
  }
  if (
    code === 'ECONNECTION' ||
    code === 'ECONNREFUSED' ||
    code === 'ECONNRESET' ||
    code === 'ESOCKET' ||
    code === 'ENOTFOUND' ||
    code === 'EAI_AGAIN'
  ) {
    return 'CONNECTION_FAILED';
  }
  if (command === 'MAIL FROM' || (msg.includes('sender') && responseCode >= 500)) {
    return 'SENDER_REJECTED';
  }
  if (
    code === 'EENVELOPE' ||
    command === 'RCPT TO' ||
    responseCode === 550 ||
    responseCode === 551 ||
    responseCode === 553
  ) {
    return 'RECIPIENT_REJECTED';
  }
  return 'DELIVERY_FAILED';
}

function isTransientEmailError(err) {
  if (!err) return false;
  if (err.code && TRANSIENT_ERROR_CODES.has(String(err.code).toUpperCase())) return true;
  if (typeof err.responseCode === 'number' && err.responseCode >= 400 && err.responseCode < 500) {
    return true;
  }
  return false;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractEmailDomain(email) {
  if (typeof email !== 'string') return '';
  const atIdx = email.indexOf('@');
  if (atIdx <= 0) return '';
  return email.slice(atIdx + 1).trim().toLowerCase().slice(0, 120);
}

function sanitizeSmtpResponse(raw) {
  if (!raw) return '';
  return String(raw)
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

function evaluateSmtpDelivery(info, recipient) {
  const accepted = Array.isArray(info?.accepted)
    ? info.accepted.map((a) => String(a).trim().toLowerCase())
    : null;
  const rejected = Array.isArray(info?.rejected)
    ? info.rejected.map((r) => String(r).trim().toLowerCase())
    : [];
  const pending = Array.isArray(info?.pending)
    ? info.pending.map((p) => String(p).trim().toLowerCase())
    : [];

  const acceptedCount = accepted ? accepted.length : 0;
  const rejectedCount = rejected.length;
  const pendingCount = pending.length;
  const recipientAccepted = accepted ? accepted.includes(recipient) : false;
  const recipientRejected = rejected.includes(recipient) || rejectedCount > 0;
  const smtpResponse = sanitizeSmtpResponse(info?.response);

  if (recipientRejected) {
    return {
      ok: false,
      queued: false,
      status: 'FAILED',
      category: 'RECIPIENT_REJECTED',
      error: 'RECIPIENT_REJECTED',
      acceptedCount,
      rejectedCount,
      pendingCount,
      smtpResponse,
    };
  }
  if (pendingCount > 0) {
    return {
      ok: false,
      queued: true,
      status: 'FAILED',
      category: 'DELIVERY_DEFERRED',
      error: 'RECIPIENT_DEFERRED',
      acceptedCount,
      rejectedCount,
      pendingCount,
      smtpResponse,
    };
  }
  if (accepted && (acceptedCount === 0 || !recipientAccepted)) {
    return {
      ok: false,
      queued: false,
      status: 'FAILED',
      category: 'RECIPIENT_REJECTED',
      error: 'RECIPIENT_NOT_ACCEPTED',
      acceptedCount,
      rejectedCount,
      pendingCount,
      smtpResponse,
    };
  }
  return {
    ok: true,
    queued: false,
    status: 'SENT',
    category: 'PROVIDER_ACCEPTED',
    error: null,
    acceptedCount,
    rejectedCount,
    pendingCount,
    smtpResponse,
  };
}

async function sendWithRetry(transporter, mailOptions, maxAttempts = 2) {
  let lastErr = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const info = await transporter.sendMail(mailOptions);
      return info;
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts && isTransientEmailError(err)) {
        await delay(300 * attempt);
        continue;
      }
      break;
    }
  }
  throw lastErr;
}

/**
 * Provider-agnostic email delivery adapter.
 *
 * Returns a truthful delivery result:
 *  - { sent: true, queued: false, status: 'SENT', provider: 'smtp', messageId }
 *  - { sent: false, queued: false, status: 'NOT_CONFIGURED', provider, error }
 *  - { sent: false, queued: false, status: 'FAILED', provider: 'smtp', error }
 *
 * NEVER logs credentials, SMTP_PASS, raw tokens, verification/reset URLs, or full email addresses.
 */
async function sendEmailNotification({ userId, to, template, metadata = {} }) {
  const provider = (process.env.NOTIFICATION_PROVIDER || 'log').trim().toLowerCase();

  if (provider === 'log') {
    if (process.env.NODE_ENV === 'production') {
      logger.error({ userId, template, provider }, 'email_provider_not_configured_in_production');
    } else {
      logger.warn({ userId, template, provider }, 'email_delivery_skipped_provider_not_configured');
    }
    return {
      sent: false,
      queued: false,
      status: 'NOT_CONFIGURED',
      category: 'NOT_CONFIGURED',
      provider: 'log',
      error: 'EMAIL_PROVIDER_NOT_CONFIGURED',
    };
  }

  if (provider !== 'smtp') {
    logger.error({ userId, template, provider }, 'email_provider_unsupported');
    return {
      sent: false,
      queued: false,
      status: 'NOT_CONFIGURED',
      category: 'NOT_CONFIGURED',
      provider,
      error: 'UNSUPPORTED_EMAIL_PROVIDER',
    };
  }

  const smtp = getSmtpConfig();
  if (!smtp.configured) {
    logger.error(
      { userId, template, provider: 'smtp', missingVars: smtp.missingVars },
      'email_smtp_configuration_incomplete',
    );
    return {
      sent: false,
      queued: false,
      status: 'NOT_CONFIGURED',
      category: 'NOT_CONFIGURED',
      provider: 'smtp',
      error: `MISSING_${smtp.missingVars.join('_')}`.slice(0, 80),
    };
  }

  const recipient = typeof to === 'string' ? to.trim().toLowerCase() : '';
  if (!recipient || !recipient.includes('@')) {
    logger.error({ userId, template, provider: 'smtp' }, 'email_recipient_missing');
    return {
      sent: false,
      queued: false,
      status: 'FAILED',
      provider: 'smtp',
      error: 'MISSING_RECIPIENT',
    };
  }

  let content;
  try {
    content = buildEmailContent(template, metadata);
  } catch (err) {
    const safeError = sanitizeDeliveryError(err);
    logger.error({ userId, template, provider: 'smtp', error: safeError }, 'email_template_build_failed');
    return {
      sent: false,
      queued: false,
      status: 'FAILED',
      provider: 'smtp',
      error: safeError,
    };
  }

  const fromHeader = smtp.fromName ? `"${smtp.fromName}" <${smtp.fromEmail}>` : smtp.fromEmail;
  const mailOptions = {
    from: fromHeader,
    to: recipient,
    subject: content.subject,
    text: content.text,
    html: content.html,
  };
  const recipientDomain = extractEmailDomain(recipient);

  try {
    const transporter = getTransporter(smtp);
    const info = await sendWithRetry(transporter, mailOptions, 2);
    const verdict = evaluateSmtpDelivery(info, recipient);

    if (!verdict.ok) {
      logger.error(
        {
          userId,
          template,
          provider: 'smtp',
          recipientDomain,
          category: verdict.category,
          error: verdict.error,
          acceptedCount: verdict.acceptedCount,
          rejectedCount: verdict.rejectedCount,
          pendingCount: verdict.pendingCount,
          smtpResponse: verdict.smtpResponse || null,
        },
        'notification_email_not_accepted',
      );
      return {
        sent: false,
        queued: verdict.queued,
        status: verdict.status,
        category: verdict.category,
        provider: 'smtp',
        error: verdict.error,
        smtpResponse: verdict.smtpResponse || null,
      };
    }

    logger.info(
      {
        userId,
        template,
        provider: 'smtp',
        recipientDomain,
        acceptedCount: verdict.acceptedCount,
        rejectedCount: verdict.rejectedCount,
        pendingCount: verdict.pendingCount,
        smtpResponse: verdict.smtpResponse || null,
      },
      'notification_email_sent',
    );

    return {
      sent: true,
      queued: false,
      status: 'SENT',
      category: 'PROVIDER_ACCEPTED',
      provider: 'smtp',
      messageId: info?.messageId || null,
      smtpResponse: verdict.smtpResponse || null,
    };
  } catch (err) {
    const safeError = sanitizeDeliveryError(err);
    const category = classifyDeliveryError(err);
    logger.error(
      {
        userId,
        template,
        provider: 'smtp',
        category,
        error: safeError,
        responseCode: err?.responseCode || null,
      },
      'notification_email_delivery_failed',
    );
    return {
      sent: false,
      queued: false,
      status: 'FAILED',
      category,
      provider: 'smtp',
      error: safeError,
    };
  }
}

async function verifyEmailTransport() {
  const provider = (process.env.NOTIFICATION_PROVIDER || 'log').trim().toLowerCase();
  if (provider !== 'smtp') {
    return { ok: false, provider, category: 'NOT_CONFIGURED', reason: 'NOT_CONFIGURED' };
  }
  const smtp = getSmtpConfig();
  if (!smtp.configured) {
    return {
      ok: false,
      provider: 'smtp',
      category: 'NOT_CONFIGURED',
      reason: 'INCOMPLETE_CONFIG',
      missingVars: smtp.missingVars,
    };
  }
  try {
    const transporter = getTransporter(smtp);
    await transporter.verify();
    return { ok: true, provider: 'smtp', category: 'AUTHENTICATED' };
  } catch (err) {
    return {
      ok: false,
      provider: 'smtp',
      category: classifyDeliveryError(err),
      reason: sanitizeDeliveryError(err),
    };
  }
}

async function getEmailDiagnostics({ checkTransport = false } = {}) {
  const status = getEmailProviderStatus();
  const smtp = status.provider === 'smtp' ? getSmtpConfig() : null;
  const appUrlConfigured = Boolean((process.env.APP_URL || '').trim());
  const transport = checkTransport ? await verifyEmailTransport() : null;

  return {
    provider: status.provider,
    configured: status.configured,
    missingVars: status.missingVars,
    hint: status.hint || null,
    senderConfigured: Boolean(smtp?.fromEmail && smtp.fromEmail.includes('@')),
    smtpAuthConfigured: Boolean(smtp?.user && smtp?.pass),
    smtpPort: smtp?.configured ? smtp.port : null,
    smtpSecure: smtp?.configured ? smtp.secure : null,
    appUrlConfigured,
    transport: transport
      ? {
          ok: transport.ok,
          category: transport.category,
          reason: transport.reason || null,
          checkedAt: new Date().toISOString(),
        }
      : null,
  };
}

async function sendSmsNotification({ userId, template, metadata = {} }) {
  const provider = process.env.NOTIFICATION_PROVIDER || 'log';
  if (provider === 'log') {
    logger.info({ userId, template, provider, hasMetadata: Object.keys(metadata).length > 0 }, 'notification_sms_queued');
    return { sent: false, queued: true, provider: 'log' };
  }
  logger.warn({ userId, template, provider }, 'notification_sms_not_configured');
  return { sent: false, queued: false, provider };
}

module.exports = {
  sendEmailNotification,
  sendSmsNotification,
  getEmailProviderStatus,
  verifyEmailTransport,
  getEmailDiagnostics,
  classifyDeliveryError,
  evaluateSmtpDelivery,
  sanitizeSmtpResponse,
  extractEmailDomain,
  maskEmail,
  resetTransporterForTesting,
};
