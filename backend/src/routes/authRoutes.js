const express = require('express');
const rateLimit = require('express-rate-limit');
const { login, getMe, changePassword, adminCheck } = require('../controllers/authController');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    data: null,
    message: 'Too many login attempts, please try again after 15 minutes',
  },
});

// Public authentication route (rate-limited: 10 attempts per 15 min per IP)
router.post('/login', loginLimiter, login);

// Protected authentication routes
router.get('/me', verifyToken, getMe);
router.patch('/change-password', verifyToken, changePassword);
router.get('/admin-check', verifyToken, requireRole('admin'), adminCheck);

module.exports = router;
