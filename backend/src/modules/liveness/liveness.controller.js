const livenessService = require('./liveness.service');

async function statusHandler(req, res, next) {
  try {
    const result = await livenessService.getMyLivenessStatus(req.userId);
    return res.json({ liveness: result });
  } catch (err) {
    return next(err);
  }
}

async function startChallengeHandler(req, res, next) {
  try {
    const challenge = await livenessService.startChallenge(req.userId, req.body);
    return res.status(201).json({ challenge });
  } catch (err) {
    return next(err);
  }
}

async function submitChallengeHandler(req, res, next) {
  try {
    const result = await livenessService.submitChallenge(req.userId, req.body);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  statusHandler,
  startChallengeHandler,
  submitChallengeHandler,
};
