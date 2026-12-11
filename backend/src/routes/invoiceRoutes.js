const express = require('express');
const {
  getBusinessSettings,
  listInvoices,
  getInvoiceById,
  downloadInvoicePdf,
  createInvoice,
  cancelInvoice,
} = require('../controllers/invoiceController');
const { verifyToken } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(verifyToken);

router.get('/business-settings', getBusinessSettings);
router.get('/', listInvoices);
router.get('/:id/pdf', downloadInvoicePdf);
router.get('/:id', getInvoiceById);
router.post('/', createInvoice);
router.patch('/:id/cancel', cancelInvoice);
router.post('/:id/cancel', cancelInvoice);

module.exports = router;
