const router = require('express').Router();
const { protect } = require('../middleware/auth');
const { getMe, updateMe, deleteMe } = require('../controllers/authController');
// Express 4 does not automatically forward rejected async handlers.
const wrap = handler => (req, res, next) => Promise.resolve().then(() => handler(req, res, next)).catch(next);
router.get('/', protect, wrap(getMe));
router.get('/me', protect, wrap(getMe));
router.put('/me', protect, wrap(updateMe));
router.delete('/me', protect, wrap(deleteMe));
module.exports = router;
