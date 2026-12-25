const matchingService = require('./matching.service');

async function listMatchesHandler(req, res, next) {
  try {
    const result = await matchingService.listMatches(req.userId, req.query);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function getMatchDetailHandler(req, res, next) {
  try {
    const match = await matchingService.getMatchDetail(req.userId, req.params.id);
    return res.json({ match });
  } catch (err) {
    return next(err);
  }
}

module.exports = { listMatchesHandler, getMatchDetailHandler };

