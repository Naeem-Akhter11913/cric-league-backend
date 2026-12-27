const express = require('express');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/rbac.middleware');
const { ROLES } = require('../../utils/constants');
const controller = require('./organizer.controller');
const { dashboard } = require('./dashboard.controller');

const router = express.Router();


// router.post('/', authenticate, authorize([ROLES.PLAYER]), controller.createProfile);
// router.get('/me', authenticate, authorize([ROLES.PLAYER]), controller.getMyProfile);
// router.patch('/me', authenticate, authorize([ROLES.PLAYER]), controller.updateMyProfile);
router.get('/', authenticate, controller.list);
// router.post('/players', authenticate , controller.createPlayer)
// router.get('/:id', controller.getById);

router.get('/dashboard', authenticate, authorize(ROLES.ORGANIZER), dashboard);
router.get('/players/stats', authenticate, authorize(ROLES.ORGANIZER), controller.playerStats);
router.get('/players', authenticate, authorize(ROLES.ORGANIZER), controller.listPlayers);
router.post('/players', authenticate, authorize(ROLES.ORGANIZER), controller.createPlayer);
router.delete('/players/:id', authenticate, authorize(ROLES.ORGANIZER), controller.removePlayer);
router.get('/', authenticate, authorize(ROLES.SUPER_ADMIN), controller.list);

module.exports = router;