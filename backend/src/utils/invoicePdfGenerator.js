const PDFDocument = require('pdfkit');
const { amountInIndianWords } = require('./numberToWords');

const fmtCurrency = (val) => `Rs. ${Number(val || 0).toFixed(2)}`;
const fmtDate = (val) => (val ? String(val).slice(0, 10) : '-');

/**
 * Stream a formatted GST Tax Invoice PDF into an Express response.
 */
const streamInvoicePdf = (res, { invoice, items, business }) => {
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  const isInterstate = invoice.supply_type === 'INTER_STATE';

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${invoice.invoice_number}.pdf"`,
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

  // -------------------------------------------------------------------------
  // HEADER: Business Info + TAX INVOICE Title
  // -------------------------------------------------------------------------
  doc
    .font('Helvetica-Bold')
    .fontSize(16)
    .fillColor('#0f172a')
    .text(business?.business_name || 'GST Billing Business', pageLeft, 40, {
      width: 340,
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
      { width: 340 },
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
    .fillColor('#1d4ed8')
    .text('TAX INVOICE', 380, 40, { width: 175, align: 'right' });

  doc
    .font('Helvetica-Bold')
    .fontSize(10)
    .fillColor('#0f172a')
    .text(`Invoice #: ${invoice.invoice_number}`, 380, 66, { width: 175, align: 'right' });

  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor('#334155')
    .text(`Date: ${fmtDate(invoice.invoice_date)}`, 380, 82, { width: 175, align: 'right' })
    .text(`Due Date: ${fmtDate(invoice.due_date)}`, 380, 95, { width: 175, align: 'right' })
    .text(
      `Supply: ${isInterstate ? 'Inter-State (IGST)' : 'Intra-State (CGST+SGST)'}`,
      380,
      108,
      { width: 175, align: 'right' },
    )
    .text(`Status: ${invoice.status}`, 380, 121, { width: 175, align: 'right' });

  let y = Math.max(leftHeaderBottom, 136) + 12;

  doc.moveTo(pageLeft, y).lineTo(pageRight, y).strokeColor('#cbd5e1').lineWidth(1).stroke();
  y += 12;

  // -------------------------------------------------------------------------
  // BILL TO (Customer Details)
  // -------------------------------------------------------------------------
  doc
    .font('Helvetica-Bold')
    .fontSize(9)
    .fillColor('#64748b')
    .text('BILL TO', pageLeft, y);

  y += 13;
  doc
    .font('Helvetica-Bold')
    .fontSize(11)
    .fillColor('#0f172a')
    .text(
      invoice.customer_company
        ? `${invoice.customer_name} (${invoice.customer_company})`
        : invoice.customer_name,
      pageLeft,
      y,
    );

  y = doc.y + 3;
  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor('#334155')
    .text(`GSTIN: ${invoice.customer_gstin || 'Unregistered (B2C)'}`, pageLeft, y)
    .text(
      `Place of Supply: ${invoice.customer_state} (State Code: ${invoice.customer_state_code})`,
      pageLeft,
      doc.y + 2,
    )
    .text(
      `Address: ${invoice.customer_address}, ${invoice.customer_city}, ${invoice.customer_state} - ${invoice.customer_pincode}`,
      pageLeft,
      doc.y + 2,
      { width: contentWidth },
    )
    .text(`Phone: ${invoice.customer_phone || '-'}`, pageLeft, doc.y + 2);

  y = doc.y + 16;

  // -------------------------------------------------------------------------
  // ITEMS TABLE
  // -------------------------------------------------------------------------
  const cols = [
    { label: '#', x: pageLeft + 4, width: 18, align: 'left' },
    { label: 'Item Description', x: pageLeft + 24, width: 146, align: 'left' },
    { label: 'HSN', x: pageLeft + 172, width: 52, align: 'left' },
    { label: 'Qty', x: pageLeft + 226, width: 32, align: 'right' },
    { label: 'Rate', x: pageLeft + 260, width: 62, align: 'right' },
    { label: 'Taxable', x: pageLeft + 324, width: 66, align: 'right' },
    { label: 'GST%', x: pageLeft + 392, width: 32, align: 'right' },
    { label: 'Tax Amt', x: pageLeft + 426, width: 58, align: 'right' },
    { label: 'Total', x: pageLeft + 486, width: 65, align: 'right' },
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
    doc.text(Number(item.unit_price).toFixed(2), cols[4].x, rowY, {
      width: cols[4].width,
      align: cols[4].align,
    });
    doc.text(Number(item.taxable_amount).toFixed(2), cols[5].x, rowY, {
      width: cols[5].width,
      align: cols[5].align,
    });
    doc.text(`${Number(item.gst_rate).toFixed(0)}%`, cols[6].x, rowY, {
      width: cols[6].width,
      align: cols[6].align,
    });
    doc.text(lineTax.toFixed(2), cols[7].x, rowY, {
      width: cols[7].width,
      align: cols[7].align,
    });
    doc.font('Helvetica-Bold').text(Number(item.line_total).toFixed(2), cols[8].x, rowY, {
      width: cols[8].width,
      align: cols[8].align,
    });

    y += rowHeight;
    doc
      .moveTo(pageLeft, y)
      .lineTo(pageRight, y)
      .strokeColor('#e2e8f0')
      .lineWidth(0.5)
      .stroke();
  });

  // -------------------------------------------------------------------------
  // TOTALS + AMOUNT IN WORDS
  // -------------------------------------------------------------------------
  if (y + 180 > 780) {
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
    .text('AMOUNT IN WORDS (INR)', pageLeft, wordsStartY, { width: 270 });

  doc
    .font('Helvetica-Bold')
    .fontSize(9.5)
    .fillColor('#0f172a')
    .text(amountInIndianWords(invoice.total_amount), pageLeft, wordsStartY + 14, {
      width: 270,
    });

  if (invoice.notes) {
    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .fillColor('#64748b')
      .text('NOTES', pageLeft, doc.y + 12, { width: 270 });
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#334155')
      .text(invoice.notes, pageLeft, doc.y + 3, { width: 270 });
  }

  const summaryX = 335;
  const summaryValX = 445;
  const summaryValW = 110;
  let sy = wordsStartY;

  const drawSummaryRow = (label, value, bold = false) => {
    doc
      .font(bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(bold ? 10 : 9)
      .fillColor(bold ? '#0f172a' : '#334155')
      .text(label, summaryX, sy, { width: 105 })
      .text(value, summaryValX, sy, { width: summaryValW, align: 'right' });
    sy += bold ? 18 : 15;
  };

  drawSummaryRow('Subtotal (Taxable):', fmtCurrency(invoice.subtotal));
  if (isInterstate) {
    drawSummaryRow('IGST:', fmtCurrency(invoice.igst_amount));
  } else {
    drawSummaryRow('CGST:', fmtCurrency(invoice.cgst_amount));
    drawSummaryRow('SGST:', fmtCurrency(invoice.sgst_amount));
  }
  if (Number(invoice.discount_amount) > 0) {
    drawSummaryRow('Discount:', `-${fmtCurrency(invoice.discount_amount)}`);
  }

  doc
    .moveTo(summaryX, sy)
    .lineTo(pageRight, sy)
    .strokeColor('#cbd5e1')
    .lineWidth(0.75)
    .stroke();
  sy += 6;

  drawSummaryRow('Grand Total:', fmtCurrency(invoice.total_amount), true);
  drawSummaryRow('Paid Amount:', fmtCurrency(invoice.paid_amount));
  drawSummaryRow('Balance Due:', fmtCurrency(invoice.balance_due), true);

  // Footer
  const footerY = Math.max(doc.y, sy) + 32;
  doc
    .font('Helvetica')
    .fontSize(8.5)
    .fillColor('#64748b')
    .text('This is a computer-generated GST tax invoice.', pageLeft, footerY)
    .text(`For ${business?.business_name || 'Authorized Signatory'}`, 355, footerY, {
      width: 200,
      align: 'right',
    });

  doc.end();
};

module.exports = { streamInvoicePdf };
