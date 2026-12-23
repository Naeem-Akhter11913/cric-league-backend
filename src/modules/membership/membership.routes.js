const express = require('express');
const c = require('./membership.controller');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/rbac.middleware');
const validate = require('../../middlewares/validate.middleware');
const { createRequestSchema, createInviteSchema, idParamSchema, playerParamSchema } = require('./membership.validation');
const { ROLES } = require('../../utils/constants');

const router = express.Router();
router.use(authenticate);

const PLAYER = authorize(ROLES.PLAYER);
const CAPTAIN = authorize(ROLES.TEAM);

/* ---- player asks to join a team ---- */
router.post('/requests', PLAYER, validate(createRequestSchema), c.sendRequest);
router.get('/requests/mine', PLAYER, c.myRequests);
router.patch('/requests/:id/cancel', PLAYER, validate(idParamSchema), c.cancelRequest);
router.post('/leave', PLAYER, c.leaveTeam);

/* ---- captain handles those requests ---- */
router.get('/requests/incoming', CAPTAIN, c.incomingRequests);
router.patch('/requests/:id/approve', CAPTAIN, validate(idParamSchema), c.approve);
router.patch('/requests/:id/reject', CAPTAIN, validate(idParamSchema), c.reject);
router.delete('/players/:playerId', CAPTAIN, validate(playerParamSchema), c.removePlayer);

/* ---- captain invites a free agent ---- */
router.post('/invites', CAPTAIN, validate(createInviteSchema), c.sendInvite);
router.get('/invites/sent', CAPTAIN, c.sentInvites);
router.patch('/invites/:id/cancel', CAPTAIN, validate(idParamSchema), c.cancelInvite);

/* ---- player answers an invitation ---- */
router.get('/invites/mine', PLAYER, c.myInvites);
router.patch('/invites/:id/accept', PLAYER, validate(idParamSchema), c.acceptInvite);
router.patch('/invites/:id/decline', PLAYER, validate(idParamSchema), c.declineInvite);

module.exports = router;