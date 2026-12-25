const http = require('http');
const app = require('./app');
const logger = require('./lib/logger');
const { initSocket } = require('./realtime/socket');

const PORT = process.env.PORT || 3001;

if (require.main === module) {
  const server = http.createServer(app);
  initSocket(server);
  server.listen(PORT, () => {
    logger.info({ port: PORT, env: process.env.NODE_ENV || 'development' }, 'server_started');
  });
}

module.exports = app;
