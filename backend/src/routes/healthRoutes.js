const express = require('express');
const { checkHealth } = require('../controllers/healthController');

const router = express.Router();

// Health check route mounted at /api/health
router.get('/', checkHealth);

module.exports = router;
