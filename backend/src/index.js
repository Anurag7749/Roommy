const http = require('http');
const app = require('./app');
const logger = require('./lib/logger');
const prisma = require('./lib/prisma');
const { initSocket, closeSocket } = require('./realtime/socket');

const PORT = process.env.PORT || 3001;

if (require.main === module) {
  const server = http.createServer(app);
  initSocket(server);
  server.listen(PORT, () => {
    logger.info({ port: PORT, env: process.env.NODE_ENV || 'development' }, 'server_started');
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
