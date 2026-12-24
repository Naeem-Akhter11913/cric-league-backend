const express = require('express');
const c = require('./group.controller');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/rbac.middleware');
const validate = require('../../middlewares/validate.middleware');
const v = require('./group.validation');
const { ROLES } = require('../../utils/constants');

const router = express.Router();
router.use(authenticate);

const PLAYER = authorize(ROLES.PLAYER);
const OWNER = authorize(ROLES.TEAM, ROLES.ORGANIZER); // captain or organizer

/* ---------------- player ---------------- */
router.get('/mine', PLAYER, c.myGroup);
router.get('/directory', PLAYER, c.directory);                       // names + member count only
router.post('/requests', PLAYER, validate(v.requestSchema), c.sendRequest);
router.get('/requests/mine', PLAYER, c.myRequests);
router.patch('/requests/:id/cancel', PLAYER, validate(v.idParam), c.cancelMyRequest);
router.post('/leave', PLAYER, c.leaveGroup);
router.get('/invites/mine', PLAYER, c.myInvites);
router.patch('/invites/:id/accept', PLAYER, validate(v.idParam), c.acceptInvite);
router.patch('/invites/:id/decline', PLAYER, validate(v.idParam), c.declineInvite);

/* ---------------- captain / organizer ---------------- */
router.get('/members', OWNER, c.members);                            // page 1: internal players
router.delete('/members/:playerId', OWNER, validate(v.playerParam), c.removeMember);
router.get('/outsiders', OWNER, c.outsiders);                        // page 2: outside players
router.get('/requests/incoming', OWNER, c.incomingRequests);
router.patch('/requests/:id/approve', OWNER, validate(v.idParam), c.approve);
router.patch('/requests/:id/reject', OWNER, validate(v.idParam), c.reject);
router.post('/invites', OWNER, validate(v.inviteSchema), c.sendInvite);
router.get('/invites/sent', OWNER, c.sentInvites);
router.patch('/invites/:id/cancel', OWNER, validate(v.idParam), c.cancelInvite);

module.exports = router;