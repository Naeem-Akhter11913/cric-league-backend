const express = require('express');
const controller = require('./team.controller');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/rbac.middleware');
const validate = require('../../middlewares/validate.middleware');
const { createTeamSchema, updateTeamSchema } = require('./team.validation');
const { ROLES } = require('../../utils/constants');

const router = express.Router();
router.use(authenticate);

// captain (static paths FIRST - otherwise '/:id' swallows 'me' and 'stats')
router.post('/', authorize(ROLES.TEAM), validate(createTeamSchema), controller.createTeam);
router.get('/me', authorize(ROLES.TEAM), controller.getMyTeam);
router.patch('/me', authorize(ROLES.TEAM), validate(updateTeamSchema), controller.updateMyTeam);
router.delete('/me', authorize(ROLES.TEAM), controller.deleteMyTeam);

// organizer
router.get('/stats', authorize(ROLES.ORGANIZER), controller.stats);

// everyone logged in
router.get('/', controller.list);
router.get('/:id', controller.getById);

module.exports = router;
