const express = require('express');
const c = require('./membership.controller');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/rbac.middleware');
const validate = require('../../middlewares/validate.middleware');
const { createRequestSchema, idParamSchema, playerParamSchema } = require('./membership.validation');
const { ROLES } = require('../../utils/constants');

const router = express.Router();
router.use(authenticate);

// player
router.post('/requests', authorize(ROLES.PLAYER), validate(createRequestSchema), c.sendRequest);
router.get('/requests/mine', authorize(ROLES.PLAYER), c.myRequests);
router.patch('/requests/:id/cancel', authorize(ROLES.PLAYER), validate(idParamSchema), c.cancelRequest);
router.post('/leave', authorize(ROLES.PLAYER), c.leaveTeam);

// captain (static paths first, then /:id)
router.get('/requests/incoming', authorize(ROLES.TEAM), c.incomingRequests);
router.patch('/requests/:id/approve', authorize(ROLES.TEAM), validate(idParamSchema), c.approve);
router.patch('/requests/:id/reject', authorize(ROLES.TEAM), validate(idParamSchema), c.reject);
router.delete('/players/:playerId', authorize(ROLES.TEAM), validate(playerParamSchema), c.removePlayer);

module.exports = router;
