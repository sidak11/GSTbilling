const express = require('express');
const { listAuditLogs } = require('../controllers/auditLogController');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(verifyToken, requireRole('admin'));

router.get('/', listAuditLogs);

module.exports = router;
