const express = require('express');
const c = require('./team.controller');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/rbac.middleware');
const validate = require('../../middlewares/validate.middleware');
const v = require('./team.validation');
const { ROLES } = require('../../utils/constants');

const router = express.Router();
router.use(authenticate);

const OWNER = authorize(ROLES.TEAM, ROLES.ORGANIZER); // captain or organizer

// static paths first
router.get('/stats', authorize(ROLES.ORGANIZER), c.stats);
router.get('/', c.list);                                              // only the teams I may see
router.post('/', OWNER, validate(v.createTeamSchema), c.createTeam);

router.get('/:id', validate(v.idParam), c.getById);
router.patch('/:id', OWNER, validate(v.updateTeamSchema), c.updateTeam);
router.put('/:id/players', OWNER, validate(v.setPlayersSchema), c.setPlayers);
router.delete('/:id', OWNER, validate(v.idParam), c.deleteTeam);

module.exports = router;