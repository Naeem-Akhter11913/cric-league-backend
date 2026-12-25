const express = require('express');
const c = require('./public.controller');

const router = express.Router();

// NO authentication on purpose: live and finished match scores only
router.get('/scores', c.scores);
router.get('/scores/:id', c.scoreDetail);

module.exports = router;