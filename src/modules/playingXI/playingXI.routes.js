const express = require('express');
const authorize = require('../../middlewares/rbac.middleware');
const authenticate = require('../../middlewares/auth.middleware');
const { ROLES } = require('../../utils/constants');
const { get, save, remove, list } = require('./playingXI.controller');

const router = express.Router();

// captain: own team only | organizer: teams approved in their tournaments (checked in the controller)
const guard = [authenticate, authorize(ROLES.TEAM, ROLES.ORGANIZER)];

router.get('/playing-xi', guard, get);
router.post('/playing-xi', guard, save);
router.get('/playing-xi/list', guard, list);
router.delete('/playing-xi/:id', guard, remove);

module.exports = router;
