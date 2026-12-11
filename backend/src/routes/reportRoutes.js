const express = require('express');
const {
  getDashboardSummary,
  getMonthlyGstReport,
  getItcReport,
  getCustomerSalesReport,
  getProductSalesReport,
  getGstr1B2bReport,
  getGstr1B2cReport,
  getHsnSummaryReport,
  getCreditNotesReport,
  getGstr3bSummaryReport,
  getReceivablesAgeingReport,
} = require('../controllers/reportController');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(verifyToken, requireRole('admin'));

router.get('/dashboard', getDashboardSummary);
router.get('/gst-summary', getMonthlyGstReport);
router.get('/itc-summary', getItcReport);
router.get('/customer-sales', getCustomerSalesReport);
router.get('/product-sales', getProductSalesReport);
router.get('/gstr1-b2b', getGstr1B2bReport);
router.get('/gstr1-b2c', getGstr1B2cReport);
router.get('/hsn-summary', getHsnSummaryReport);
router.get('/credit-notes', getCreditNotesReport);
router.get('/gstr3b-summary', getGstr3bSummaryReport);
router.get('/receivables-ageing', getReceivablesAgeingReport);

module.exports = router;
