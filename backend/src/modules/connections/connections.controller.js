const connectionsService = require('./connections.service');

async function listConnectionsHandler(req, res, next) {
  try {
    const connections = await connectionsService.listMyConnections(req.userId);
    return res.json({ connections });
  } catch (err) {
    return next(err);
  }
}

async function sendConnectionHandler(req, res, next) {
  try {
    const idempotencyKey = req.get('idempotency-key') || null;
    const connection = await connectionsService.sendConnectionRequest(req.userId, req.body, idempotencyKey);
    return res.status(201).json({ connection });
  } catch (err) {
    return next(err);
  }
}

async function acceptConnectionHandler(req, res, next) {
  try {
    const connection = await connectionsService.acceptConnection(req.userId, req.params.id);
    return res.json({ connection });
  } catch (err) {
    return next(err);
  }
}

async function declineConnectionHandler(req, res, next) {
  try {
    const connection = await connectionsService.declineConnection(req.userId, req.params.id);
    return res.json({ connection });
  } catch (err) {
    return next(err);
  }
}

async function revokeConnectionHandler(req, res, next) {
  try {
    const connection = await connectionsService.revokeConnection(req.userId, req.params.id);
    return res.json({ connection });
  } catch (err) {
    return next(err);
  }
}

async function contactConsentHandler(req, res, next) {
  try {
    const result = await connectionsService.updateContactConsent(req.userId, req.params.id, req.body);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listConnectionsHandler,
  sendConnectionHandler,
  acceptConnectionHandler,
  declineConnectionHandler,
  revokeConnectionHandler,
  contactConsentHandler,
};

