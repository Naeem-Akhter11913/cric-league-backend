// const express = require('express');
// const controller = require('./tournament.controller');
// const reg = require('./registration.controller');
// const authenticate = require('../../middlewares/auth.middleware');
// const authorize = require('../../middlewares/rbac.middleware');
// const validate = require('../../middlewares/validate.middleware');
// const v = require('./tournament.validation');
// const { ROLES } = require('../../utils/constants');

// const router = express.Router();
// router.use(authenticate);
// const ORG = authorize(ROLES.ORGANIZER);
// const TEAM = authorize(ROLES.TEAM);

// // ---- static paths first
// router.get('/', controller.list);
// router.post('/', ORG, validate(v.createTournamentSchema), controller.createTournament);
// router.patch('/', ORG, validate(v.updateTournamentSchema), controller.updateTournament); // old UI: id in body
// router.get('/single', ORG, controller.getTournament);
// router.get('/my-registrations', TEAM, reg.myRegistrations);

// // ---- by id
// router.get('/:id', controller.getById);
// router.patch('/:id', ORG, validate(v.updateTournamentSchema), controller.updateTournament);
// router.delete('/:id', ORG, controller.deleteTournament);

// // ---- team entry flow
// router.post('/:id/register', TEAM, validate(v.registerTeamSchema), reg.registerMyTeam);
// router.delete('/:id/register', TEAM, validate(v.idParam), reg.withdrawMyTeam);
// router.get('/:id/registrations', ORG, validate(v.idParam), reg.listRegistrations);
// router.patch('/:id/registrations/:entryId', ORG, validate(v.reviewSchema), reg.reviewRegistration);

// module.exports = router;



const express = require('express');
const controller = require('./tournament.controller');
const reg = require('./registration.controller');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/rbac.middleware');
const validate = require('../../middlewares/validate.middleware');
const v = require('./tournament.validation');
const { ROLES } = require('../../utils/constants');

const router = express.Router();
router.use(authenticate);
const ORG = authorize(ROLES.ORGANIZER);
// const TEAM = authorize(ROLES.TEAM);
const TEAM = authorize(ROLES.TEAM, ROLES.ORGANIZER);

// ---- static paths first
router.get('/', controller.list);
router.post('/', ORG, validate(v.createTournamentSchema), controller.createTournament);
router.patch('/', ORG, validate(v.updateTournamentSchema), controller.updateTournament); // old UI: id in body
router.get('/single', ORG, controller.getTournament);
router.get('/my-registrations', TEAM, reg.myRegistrations);

// ---- by id
router.get('/:id', controller.getById);
router.patch('/:id', ORG, validate(v.updateTournamentSchema), controller.updateTournament);
router.delete('/:id', ORG, controller.deleteTournament);

// ---- team entry flow
router.post('/:id/register', TEAM, validate(v.registerTeamSchema), reg.registerMyTeam);
router.delete('/:id/register', TEAM, validate(v.withdrawSchema), reg.withdrawMyTeam);
router.delete('/:id/register', TEAM, validate(v.idParam), reg.withdrawMyTeam);
router.get('/:id/registrations', ORG, validate(v.idParam), reg.listRegistrations);
router.patch('/:id/registrations/:entryId', ORG, validate(v.reviewSchema), reg.reviewRegistration);

module.exports = router;
