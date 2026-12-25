const express = require('express');
const controller = require('./player.controller');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/rbac.middleware');
const validate = require('../../middlewares/validate.middleware');
const { updateProfileSchema } = require('./player.validation');
const { ROLES } = require('../../utils/constants');

const router = express.Router();

// player: own profile (created automatically at registration)
router.get('/me', authenticate, authorize(ROLES.PLAYER), controller.getMyProfile);
router.patch('/me', authenticate, authorize(ROLES.PLAYER), validate(updateProfileSchema), controller.updateMyProfile);



// captain / organizer: browse players (e.g. ?available=true for free agents)
router.get('/', authenticate, authorize(ROLES.TEAM, ROLES.ORGANIZER), controller.list);
router.get('/:id', authenticate, controller.getById);

module.exports = router;
