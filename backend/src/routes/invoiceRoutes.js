const express = require('express');
const {
  getBusinessSettings,
  listInvoices,
  getInvoiceById,
  downloadInvoicePdf,
  emailInvoice,
  createInvoice,
  cancelInvoice,
} = require('../controllers/invoiceController');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(verifyToken);

router.get('/business-settings', getBusinessSettings);
router.get('/', listInvoices);
router.get('/:id/pdf', downloadInvoicePdf);
router.post('/:id/email', emailInvoice);
router.get('/:id', getInvoiceById);
router.post('/', createInvoice);
router.patch('/:id/cancel', requireRole('admin'), cancelInvoice);
router.post('/:id/cancel', requireRole('admin'), cancelInvoice);

module.exports = router;
