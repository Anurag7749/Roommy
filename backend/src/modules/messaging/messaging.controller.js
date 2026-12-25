const messagingService = require('./messaging.service');

async function listConversationsHandler(req, res, next) {
  try {
    const conversations = await messagingService.listMyConversations(req.userId);
    return res.json({ conversations });
  } catch (err) {
    return next(err);
  }
}

async function listMessagesHandler(req, res, next) {
  try {
    const result = await messagingService.listMessages(req.userId, req.params.id, req.query);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function sendMessageHandler(req, res, next) {
  try {
    const message = await messagingService.sendMessage(req.userId, req.params.id, req.body);
    return res.status(201).json({ message });
  } catch (err) {
    return next(err);
  }
}

async function markReadHandler(req, res, next) {
  try {
    const result = await messagingService.markConversationRead(req.userId, req.params.id);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listConversationsHandler,
  listMessagesHandler,
  sendMessageHandler,
  markReadHandler,
};

