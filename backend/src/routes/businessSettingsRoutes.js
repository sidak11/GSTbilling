const express = require('express');
const { getSettings, updateSettings } = require('../controllers/businessSettingsController');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(verifyToken);

router.get('/', getSettings);
router.put('/', requireRole('admin'), updateSettings);

module.exports = router;
