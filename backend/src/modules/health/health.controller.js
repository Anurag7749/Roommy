const prisma = require('../../lib/prisma');

const healthController = {
  getHealth: (req, res) => {
    res.json({ status: 'ok', uptime: process.uptime() });
  },
  getReadiness: async (req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return res.status(200).json({ status: 'ready', database: 'ok' });
    } catch {
      return res.status(503).json({
        status: 'not_ready',
        database: 'unavailable',
      });
    }
  },
};

module.exports = { healthController };
