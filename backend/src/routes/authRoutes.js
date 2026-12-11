const express = require('express');
const { login, getMe, adminCheck } = require('../controllers/authController');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');

const router = express.Router();

// Public authentication route
router.post('/login', login);

// Protected authentication routes
router.get('/me', verifyToken, getMe);
router.get('/admin-check', verifyToken, requireRole('admin'), adminCheck);

module.exports = router;
