const express = require('express');
const {
  getInventoryOverview,
  listLowStock,
  listStockMovements,
  recordStockPurchase,
} = require('../controllers/inventoryController');
const { verifyToken } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(verifyToken);

router.get('/', getInventoryOverview);
router.get('/low-stock', listLowStock);
router.get('/movements', listStockMovements);
router.post('/purchase', recordStockPurchase);

module.exports = router;
