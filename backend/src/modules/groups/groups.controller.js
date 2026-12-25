const groupsService = require('./groups.service');

async function createGroupHandler(req, res, next) {
  try {
    const group = await groupsService.createGroup(req.userId, req.body);
    return res.status(201).json({ group });
  } catch (err) {
    return next(err);
  }
}

async function updateGroupHandler(req, res, next) {
  try {
    const group = await groupsService.updateGroup(req.userId, req.params.id, req.body);
    return res.json({ group });
  } catch (err) {
    return next(err);
  }
}

async function listGroupsHandler(req, res, next) {
  try {
    const groups = await groupsService.listMyGroups(req.userId);
    return res.json({ groups });
  } catch (err) {
    return next(err);
  }
}

async function getGroupDetailHandler(req, res, next) {
  try {
    const detail = await groupsService.getGroupDetail(req.userId, req.params.id);
    return res.json(detail);
  } catch (err) {
    return next(err);
  }
}

async function inviteHandler(req, res, next) {
  try {
    const result = await groupsService.inviteToGroup(req.userId, req.params.id, req.body);
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

async function joinHandler(req, res, next) {
  try {
    const result = await groupsService.joinGroup(req.userId, req.params.id);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function declineInviteHandler(req, res, next) {
  try {
    const result = await groupsService.declineGroupInvite(req.userId, req.params.id);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function leaveHandler(req, res, next) {
  try {
    const result = await groupsService.leaveGroup(req.userId, req.params.id);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

async function removeMemberHandler(req, res, next) {
  try {
    const result = await groupsService.removeGroupMember(req.userId, req.params.id, req.params.userId);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createGroupHandler,
  updateGroupHandler,
  listGroupsHandler,
  getGroupDetailHandler,
  inviteHandler,
  joinHandler,
  declineInviteHandler,
  leaveHandler,
  removeMemberHandler,
};
