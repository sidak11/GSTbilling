const express = require('express');
const {
  listPurchases,
  getPurchaseById,
  createPurchase,
  recordSupplierPayment,
} = require('../controllers/purchaseController');
const { verifyToken } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(verifyToken);

router.get('/', listPurchases);
router.get('/:id', getPurchaseById);
router.post('/', createPurchase);
router.post('/:id/payments', recordSupplierPayment);

module.exports = router;
