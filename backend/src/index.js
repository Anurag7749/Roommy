const http = require('http');
const app = require('./app');
const logger = require('./lib/logger');
const prisma = require('./lib/prisma');
const { initSocket, closeSocket } = require('./realtime/socket');
const { getEmailProviderStatus } = require('./lib/notifications');

const PORT = process.env.PORT || 3001;

if (require.main === module) {
  const server = http.createServer(app);
  initSocket(server);
  server.listen(PORT, () => {
    logger.info({ port: PORT, env: process.env.NODE_ENV || 'development' }, 'server_started');
    const emailStatus = getEmailProviderStatus();
    if (!emailStatus.configured) {
      const logFn = process.env.NODE_ENV === 'production' ? logger.error.bind(logger) : logger.warn.bind(logger);
      logFn(
        {
          provider: emailStatus.provider,
          missingVars: emailStatus.missingVars,
          ...(emailStatus.hint ? { hint: emailStatus.hint } : {}),
        },
        'email_service_not_configured',
      );
    } else {
      logger.info(
        {
          provider: emailStatus.provider,
          smtpPort: Number(process.env.SMTP_PORT || 587),
          smtpSecure: (process.env.SMTP_SECURE || '').trim().toLowerCase() === 'true' || Number(process.env.SMTP_PORT || 587) === 465,
          senderConfigured: Boolean((process.env.EMAIL_FROM || process.env.SMTP_USER || '').trim()),
          appUrlConfigured: Boolean((process.env.APP_URL || '').trim()),
        },
        'email_service_configured',
      );
    }
  });

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'server_shutting_down');

    const forceTimer = setTimeout(() => {
      logger.error('server_shutdown_timeout');
      process.exit(1);
    }, 10000);
    if (typeof forceTimer.unref === 'function') forceTimer.unref();

    closeSocket();
    server.close(async () => {
      try {
        await prisma.$disconnect();
      } catch (err) {
        logger.error({ err: { message: err?.message } }, 'prisma_disconnect_failed');
      }
      clearTimeout(forceTimer);
      logger.info('server_stopped');
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

module.exports = app;
