const express = require('express');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/rbac.middleware');
const { ROLES } = require('../../utils/constants');
const c = require('./scoring.controller');
// LOOK at a match: the assigned scorer, or the organizer who owns it
// const view = [authenticate, authorize([ROLES.ORGANIZER, ROLES.SCORER])];
// CHANGE the score: ONLY the scorer. (The controller also checks he is the scorer assigned to THIS match.)
const scorerOnly = [authenticate, authorize([ROLES.SCORER])];

const router = express.Router();
const guard = [authenticate, authorize([ROLES.ORGANIZER, ROLES.SCORER])];

router.get('/dashboard', scorerOnly, c.dashboard);
router.get('/my-matches', guard, c.myMatches);
router.get('/:matchId/state', guard, c.state);
router.get('/:matchId/live', guard, c.live);

router.post('/:matchId/toss', guard, c.toss);
router.post('/:matchId/innings/start', guard, c.startInnings);
router.post('/:matchId/batter', guard, c.selectBatter);
router.post('/:matchId/bowler', guard, c.selectBowler);
router.post('/:matchId/ball', guard, c.recordBall);
router.delete('/:matchId/ball/last', guard, c.undo);

// router.get('/:matchId/live', guard, c.live);


module.exports = router;