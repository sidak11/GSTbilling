const PDFDocument = require('pdfkit');
const { amountInIndianWords } = require('./numberToWords');

const fmtCurrency = (val) => `Rs. ${Number(val || 0).toFixed(2)}`;
const fmtDate = (val) => (val ? String(val).slice(0, 10) : '-');

/**
 * Stream a formatted GST Credit Note PDF into an Express response.
 */
const streamCreditNotePdf = (res, { creditNote, items, business }) => {
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  const isInterstate = creditNote.supply_type === 'INTER_STATE';
  const safeFilename = String(creditNote.credit_note_number || 'credit-note').replace(/[\\/]/g, '-');

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${safeFilename}.pdf"`,
  );
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');

  doc.on('error', (err) => {
    if (!res.headersSent) {
      res.status(500).json({ success: false, data: null, message: err.message });
    } else {
      res.end();
    }
  });

  doc.pipe(res);

  const pageLeft = 40;
  const pageRight = 555;
  const contentWidth = pageRight - pageLeft;

  // Header
  doc
    .font('Helvetica-Bold')
    .fontSize(16)
    .fillColor('#0f172a')
    .text(business?.business_name || 'GST Billing Business', pageLeft, 40, {
      width: 320,
    });

  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor('#334155')
    .text(`GSTIN: ${business?.gstin || 'N/A'}`, pageLeft, doc.y + 3)
    .text(
      `${business?.address || ''}, ${business?.city || ''}, ${business?.state || ''} (${business?.state_code || ''}) - ${business?.pincode || ''}`,
      pageLeft,
      doc.y + 2,
      { width: 320 },
    )
    .text(
      `Phone: ${business?.phone || '-'} | Email: ${business?.email || '-'}`,
      pageLeft,
      doc.y + 2,
    );

  const leftHeaderBottom = doc.y;

  doc
    .font('Helvetica-Bold')
    .fontSize(18)
    .fillColor('#b91c1c')
    .text('CREDIT NOTE', 360, 40, { width: 195, align: 'right' });

  doc
    .font('Helvetica-Bold')
    .fontSize(10)
    .fillColor('#0f172a')
    .text(`Credit Note #: ${creditNote.credit_note_number}`, 360, 66, {
      width: 195,
      align: 'right',
    });

  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor('#334155')
    .text(`Note Date: ${fmtDate(creditNote.note_date)}`, 360, 82, { width: 195, align: 'right' })
    .text(`Original Invoice #: ${creditNote.invoice_number}`, 360, 95, {
      width: 195,
      align: 'right',
    })
    .text(`Invoice Date: ${fmtDate(creditNote.invoice_date)}`, 360, 108, {
      width: 195,
      align: 'right',
    })
    .text(
      `Supply: ${isInterstate ? 'Inter-State (IGST)' : 'Intra-State (CGST+SGST)'}`,
      360,
      121,
      { width: 195, align: 'right' },
    );

  let y = Math.max(leftHeaderBottom, 136) + 12;
  doc.moveTo(pageLeft, y).lineTo(pageRight, y).strokeColor('#cbd5e1').lineWidth(1).stroke();
  y += 12;

  // Customer Details
  doc
    .font('Helvetica-Bold')
    .fontSize(9)
    .fillColor('#64748b')
    .text('ISSUED TO', pageLeft, y);

  y += 13;
  doc
    .font('Helvetica-Bold')
    .fontSize(11)
    .fillColor('#0f172a')
    .text(
      creditNote.customer_company
        ? `${creditNote.customer_name} (${creditNote.customer_company})`
        : creditNote.customer_name,
      pageLeft,
      y,
    );

  y = doc.y + 3;
  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor('#334155')
    .text(`GSTIN: ${creditNote.customer_gstin || 'Unregistered (B2C)'}`, pageLeft, y)
    .text(
      `Place of Supply: ${creditNote.customer_state} (State Code: ${creditNote.customer_state_code})`,
      pageLeft,
      doc.y + 2,
    )
    .text(`Reason: ${creditNote.reason}`, pageLeft, doc.y + 4, { width: contentWidth });

  y = doc.y + 14;

  // Items Table
  const cols = [
    { label: '#', x: pageLeft + 2, width: 18, align: 'left' },
    { label: 'Item Description', x: pageLeft + 22, width: 158, align: 'left' },
    { label: 'HSN', x: pageLeft + 182, width: 52, align: 'left' },
    { label: 'Ret Qty', x: pageLeft + 236, width: 40, align: 'right' },
    { label: 'Taxable', x: pageLeft + 278, width: 68, align: 'right' },
    { label: 'GST%', x: pageLeft + 348, width: 34, align: 'right' },
    { label: 'Tax Amt', x: pageLeft + 384, width: 62, align: 'right' },
    { label: 'Line Total', x: pageLeft + 448, width: 65, align: 'right' },
  ];

  const drawTableHeader = (topY) => {
    doc.rect(pageLeft, topY, contentWidth, 22).fill('#f1f5f9');
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0f172a');
    cols.forEach((col) => {
      doc.text(col.label, col.x, topY + 7, { width: col.width, align: col.align });
    });
    doc
      .moveTo(pageLeft, topY + 22)
      .lineTo(pageRight, topY + 22)
      .strokeColor('#cbd5e1')
      .lineWidth(0.75)
      .stroke();
    return topY + 22;
  };

  y = drawTableHeader(y);

  items.forEach((item, index) => {
    const itemName = item.sku ? `${item.product_name} (${item.sku})` : item.product_name;
    doc.font('Helvetica').fontSize(8.5);
    const nameHeight = doc.heightOfString(itemName, { width: cols[1].width });
    const rowHeight = Math.max(22, nameHeight + 10);

    if (y + rowHeight > 740) {
      doc.addPage();
      y = drawTableHeader(40);
    }

    const lineTax =
      Number(item.cgst_amount || 0) +
      Number(item.sgst_amount || 0) +
      Number(item.igst_amount || 0);

    const rowY = y + 6;
    doc.font('Helvetica').fontSize(8.5).fillColor('#1e293b');
    doc.text(String(index + 1), cols[0].x, rowY, { width: cols[0].width, align: cols[0].align });
    doc.text(itemName, cols[1].x, rowY, { width: cols[1].width, align: cols[1].align });
    doc.text(item.hsn_code || '-', cols[2].x, rowY, { width: cols[2].width, align: cols[2].align });
    doc.text(String(item.quantity), cols[3].x, rowY, { width: cols[3].width, align: cols[3].align });
    doc.text(Number(item.taxable_amount).toFixed(2), cols[4].x, rowY, {
      width: cols[4].width,
      align: cols[4].align,
    });
    doc.text(`${Number(item.gst_rate || 0).toFixed(0)}%`, cols[5].x, rowY, {
      width: cols[5].width,
      align: cols[5].align,
    });
    doc.text(lineTax.toFixed(2), cols[6].x, rowY, {
      width: cols[6].width,
      align: cols[6].align,
    });
    doc.font('Helvetica-Bold').text(Number(item.line_total).toFixed(2), cols[7].x, rowY, {
      width: cols[7].width,
      align: cols[7].align,
    });

    y += rowHeight;
    doc
      .moveTo(pageLeft, y)
      .lineTo(pageRight, y)
      .strokeColor('#e2e8f0')
      .lineWidth(0.5)
      .stroke();
  });

  if (y + 160 > 780) {
    doc.addPage();
    y = 40;
  } else {
    y += 16;
  }

  const wordsStartY = y;
  doc
    .font('Helvetica-Bold')
    .fontSize(9)
    .fillColor('#64748b')
    .text('CREDIT AMOUNT IN WORDS (INR)', pageLeft, wordsStartY, { width: 260 });

  doc
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .fillColor('#0f172a')
    .text(amountInIndianWords(creditNote.total_amount), pageLeft, wordsStartY + 14, {
      width: 260,
    });

  const summaryX = 310;
  const summaryValX = 458;
  const summaryValW = 97;
  let sy = wordsStartY;

  const drawSummaryRow = (label, value, bold = false) => {
    doc
      .font(bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(bold ? 10 : 9)
      .fillColor(bold ? '#0f172a' : '#334155')
      .text(label, summaryX, sy, { width: 145 })
      .text(value, summaryValX, sy, { width: summaryValW, align: 'right' });
    sy += bold ? 18 : 15;
  };

  drawSummaryRow('Taxable Value:', fmtCurrency(creditNote.subtotal));
  if (isInterstate) {
    drawSummaryRow('IGST:', fmtCurrency(creditNote.igst_amount));
  } else {
    drawSummaryRow('CGST:', fmtCurrency(creditNote.cgst_amount));
    drawSummaryRow('SGST:', fmtCurrency(creditNote.sgst_amount));
  }

  doc
    .moveTo(summaryX, sy)
    .lineTo(pageRight, sy)
    .strokeColor('#cbd5e1')
    .lineWidth(0.75)
    .stroke();
  sy += 6;

  drawSummaryRow('Total Credit:', fmtCurrency(creditNote.total_amount), true);

  const footerY = Math.max(doc.y, sy) + 32;
  doc
    .font('Helvetica')
    .fontSize(8.5)
    .fillColor('#64748b')
    .text('This is a computer-generated GST credit note.', pageLeft, footerY)
    .text(`For ${business?.business_name || 'Authorized Signatory'}`, 355, footerY, {
      width: 200,
      align: 'right',
    });

  doc.end();
};

module.exports = { streamCreditNotePdf };
