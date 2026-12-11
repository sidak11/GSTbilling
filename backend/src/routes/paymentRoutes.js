const express = require('express');
const {
  listOutstanding,
  listPayments,
  listPaymentsByInvoice,
  recordPayment,
} = require('../controllers/paymentController');
const { verifyToken } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(verifyToken);

router.get('/outstanding', listOutstanding);
router.get('/invoice/:invoiceId', listPaymentsByInvoice);
router.get('/', listPayments);
router.post('/', recordPayment);

module.exports = router;
