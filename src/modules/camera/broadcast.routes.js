const router = require('express').Router();
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/rbac.middleware');
const c = require('./broadcast.controller');

router.use(authenticate, authorize('super_admin'));

router.get('/organizations', c.organizations);
router.get('/tournaments', c.tournaments);
router.get('/matches', c.matches);
router.get('/matches/:id', c.status);
router.post('/matches/:id/camera-link', c.link);
router.post('/matches/:id/command', c.command);
router.post('/matches/:id/live', c.live);

module.exports = router;
