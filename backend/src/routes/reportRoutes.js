const express = require('express');
const {
  getDashboardSummary,
  getMonthlyGstReport,
  getCustomerSalesReport,
  getProductSalesReport,
} = require('../controllers/reportController');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(verifyToken, requireRole('admin'));

router.get('/dashboard', getDashboardSummary);
router.get('/gst-summary', getMonthlyGstReport);
router.get('/customer-sales', getCustomerSalesReport);
router.get('/product-sales', getProductSalesReport);

module.exports = router;
