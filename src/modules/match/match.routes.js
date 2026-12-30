// const route = require('express');
// const authenticate = require('../../middlewares/auth.middleware');
// const authorize = require('../../middlewares/rbac.middleware');
// const { options, stats, list, create, cancel, update, visible, setOfficials } = require('./match.controller');

// const router = route.Router();

// // matches of MY group: organizer = the ones they created, captain = matches of their teams,
// // player = matches of the teams in the group they belong to (an outsider sees nothing)
// router.get('/visible', authenticate, authorize('organizer', 'team', 'player'), visible);

// router.get('/options', authenticate, authorize('organizer'), options);
// router.get('/stats', authenticate, authorize('organizer'), stats);
// router.get('/', authenticate, authorize('organizer'), list);
// router.post('/', authenticate, authorize('organizer'), create);
// router.put('/:id/cancel', authenticate, authorize('organizer'), cancel);
// router.patch('/:id/officials', authenticate, authorize('organizer'), setOfficials);
// router.put('/:id', authenticate, authorize('organizer'), update);

// module.exports = router;




const route = require('express');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/rbac.middleware');
const { options, stats, list, create, cancel, update, visible, setOfficials, cameraLink } = require('./match.controller');

const router = route.Router();

// matches of MY group: organizer = the ones they created, captain = matches of their teams,
// player = matches of the teams in the group they belong to (an outsider sees nothing)
router.get('/visible', authenticate, authorize('organizer', 'team', 'player'), visible);

router.get('/options', authenticate, authorize('organizer'), options);
router.get('/stats', authenticate, authorize('organizer'), stats);
router.get('/', authenticate, authorize('organizer'), list);
router.post('/', authenticate, authorize('organizer'), create);
router.post('/:id/camera-link', authenticate, authorize('organizer'), cameraLink);
router.put('/:id/cancel', authenticate, authorize('organizer'), cancel);
router.patch('/:id/officials', authenticate, authorize('organizer'), setOfficials);
router.put('/:id', authenticate, authorize('organizer'), update);

module.exports = router;