const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');

const errorHandler = require('./middleware/errorHandler');
const requestLogger = require('./middleware/requestLogger');
const { csrfOriginGuard } = require('./middleware/csrf');
const authRoutes = require('./modules/auth/auth.routes');
const profileRoutes = require('./modules/profile/profile.routes');
const preferencesRoutes = require('./modules/preferences/preferences.routes');
const schedulesRoutes = require('./modules/schedules/schedules.routes');
const matchingRoutes = require('./modules/matching/matching.routes');
const connectionsRoutes = require('./modules/connections/connections.routes');
const messagingRoutes = require('./modules/messaging/messaging.routes');
const groupsRoutes = require('./modules/groups/groups.routes');
const safetyRoutes = require('./modules/safety/safety.routes');
const livenessRoutes = require('./modules/liveness/liveness.routes');
const adminRoutes = require('./modules/admin/admin.routes');
const healthRoutes = require('./modules/health/health.routes');

const app = express();

if (process.env.TRUST_PROXY === 'true' || process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
  }),
);
app.use(
  cors({
    origin: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map((o) => o.trim()),
    credentials: true,
  }),
);
app.use(express.json({ limit: '10kb' }));
app.use(cookieParser());
app.use(csrfOriginGuard);
app.use(requestLogger);

app.use('/api/v1/health', healthRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1', profileRoutes);
app.use('/api/v1', preferencesRoutes);
app.use('/api/v1', schedulesRoutes);
app.use('/api/v1', matchingRoutes);
app.use('/api/v1', connectionsRoutes);
app.use('/api/v1', messagingRoutes);
app.use('/api/v1', groupsRoutes);
app.use('/api/v1', safetyRoutes);
app.use('/api/v1', livenessRoutes);
app.use('/api/v1', adminRoutes);

app.use((req, res) => {
  res.status(404).json({
    error: {
      code: 'RESOURCE_NOT_FOUND',
      message: 'Resource not found',
    },
  });
});

app.use(errorHandler);

module.exports = app;
