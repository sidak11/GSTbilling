const express = require('express');
const {
  listCreditNotes,
  getCreditNoteById,
  downloadCreditNotePdf,
  createCreditNote,
} = require('../controllers/creditNoteController');
const { verifyToken } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(verifyToken);

router.get('/', listCreditNotes);
router.get('/:id/pdf', downloadCreditNotePdf);
router.get('/:id', getCreditNoteById);
router.post('/', createCreditNote);

module.exports = router;
