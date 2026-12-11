const express = require('express');
const {
  listStaff,
  createStaff,
  updateStaff,
  updateStaffStatus,
  resetStaffPassword,
  getStaffById,
  getStaffSalesLog,
  getStaffPerformance,
} = require('../controllers/staffController');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');

const router = express.Router();

// All staff management endpoints require an authenticated admin JWT
router.use(verifyToken, requireRole('admin'));

// Static sub-routes mounted before /:id
router.get('/sales', getStaffSalesLog);
router.get('/performance', getStaffPerformance);

router.get('/', listStaff);
router.post('/', createStaff);
router.get('/:id', getStaffById);
router.put('/:id', updateStaff);
router.patch('/:id/status', updateStaffStatus);
router.patch('/:id/password', resetStaffPassword);

module.exports = router;
