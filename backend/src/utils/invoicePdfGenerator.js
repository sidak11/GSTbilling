const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const { amountInIndianWords } = require('./numberToWords');

const fmtCurrency = (val) => `Rs. ${Number(val || 0).toFixed(2)}`;
const fmtDate = (val) => (val ? String(val).slice(0, 10) : '-');

/**
 * Build an NPCI-compliant UPI payment deep-link URI for unpaid/partial invoices.
 */
const buildUpiPaymentUri = ({ upiId, businessName, amount, invoiceNumber }) => {
  const pa = String(upiId || '').trim();
  const pn = String(businessName || 'GST Billing Business').trim();
  const am = Number(amount || 0).toFixed(2);
  const tn = String(invoiceNumber || '').trim();
  return `upi://pay?pa=${encodeURIComponent(pa)}&pn=${encodeURIComponent(pn)}&am=${am}&cu=INR&tn=${encodeURIComponent(tn)}`;
};

/**
 * Parse a base64 image data URI (PNG/JPEG) into a Buffer for PDFKit embedding.
 */
const parseDataUriLogo = (logo) => {
  if (typeof logo !== 'string') return null;
  const match = logo.trim().match(/^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return null;
  try {
    return Buffer.from(match[2], 'base64');
  } catch {
    return null;
  }
};

/**
 * Generate a formatted GST Tax Invoice PDF as a Buffer (with UPI QR code when unpaid/partial
 * and seller bank details + terms & conditions printed in the footer).
 */
const generateInvoicePdfBuffer = async ({ invoice, items, business }) => {
  const balanceDue = Number(invoice.balance_due || 0);
  const shouldRenderUpiQr =
    (invoice.status === 'UNPAID' || invoice.status === 'PARTIAL') &&
    balanceDue > 0 &&
    Boolean(business?.upi_id && String(business.upi_id).trim());

  let qrBuffer = null;
  if (shouldRenderUpiQr) {
    const upiUri = buildUpiPaymentUri({
      upiId: business.upi_id,
      businessName: business.business_name,
      amount: balanceDue,
      invoiceNumber: invoice.invoice_number,
    });
    qrBuffer = await QRCode.toBuffer(upiUri, {
      type: 'png',
      width: 110,
      margin: 1,
    });
  }

  const logoBuffer = parseDataUriLogo(business?.logo);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks = [];
    const isInterstate = invoice.supply_type === 'INTER_STATE';

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageLeft = 40;
    const pageRight = 555;
    const contentWidth = pageRight - pageLeft;

    // -----------------------------------------------------------------------
    // HEADER: Optional Seller Logo + Business Info + TAX INVOICE Title
    // -----------------------------------------------------------------------
    let headerTextX = pageLeft;
    let headerMaxW = 340;
    let logoBottom = 40;

    if (logoBuffer) {
      try {
        doc.image(logoBuffer, pageLeft, 40, { fit: [46, 46] });
        headerTextX = pageLeft + 54;
        headerMaxW = 286;
        logoBottom = 90;
      } catch {
        // Ignore invalid image buffer rather than failing invoice PDF generation
      }
    }

    doc
      .font('Helvetica-Bold')
      .fontSize(16)
      .fillColor('#0f172a')
      .text(business?.business_name || 'GST Billing Business', headerTextX, 40, {
        width: headerMaxW,
      });

    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#334155')
      .text(`GSTIN: ${business?.gstin || 'N/A'}`, headerTextX, doc.y + 3)
      .text(
        `${business?.address || ''}, ${business?.city || ''}, ${business?.state || ''} (${business?.state_code || ''}) - ${business?.pincode || ''}`,
        headerTextX,
        doc.y + 2,
        { width: headerMaxW },
      )
      .text(
        `Phone: ${business?.phone || '-'} | Email: ${business?.email || '-'}`,
        headerTextX,
        doc.y + 2,
      );

    const leftHeaderBottom = Math.max(doc.y, logoBottom);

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

    // -----------------------------------------------------------------------
    // BILL TO (Customer Details)
    // -----------------------------------------------------------------------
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

    // -----------------------------------------------------------------------
    // ITEMS TABLE
    // -----------------------------------------------------------------------
    const cols = [
      { label: '#', x: pageLeft + 2, width: 16, align: 'left' },
      { label: 'Item Description', x: pageLeft + 20, width: 124, align: 'left' },
      { label: 'HSN', x: pageLeft + 146, width: 44, align: 'left' },
      { label: 'Qty', x: pageLeft + 192, width: 26, align: 'right' },
      { label: 'Rate', x: pageLeft + 220, width: 52, align: 'right' },
      { label: 'Disc.', x: pageLeft + 274, width: 44, align: 'right' },
      { label: 'Taxable', x: pageLeft + 320, width: 56, align: 'right' },
      { label: 'GST%', x: pageLeft + 378, width: 30, align: 'right' },
      { label: 'Tax Amt', x: pageLeft + 410, width: 48, align: 'right' },
      { label: 'Total', x: pageLeft + 460, width: 53, align: 'right' },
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
      doc.text(Number(item.discount_amount || 0).toFixed(2), cols[5].x, rowY, {
        width: cols[5].width,
        align: cols[5].align,
      });
      doc.text(Number(item.taxable_amount).toFixed(2), cols[6].x, rowY, {
        width: cols[6].width,
        align: cols[6].align,
      });
      doc.text(`${Number(item.gst_rate).toFixed(0)}%`, cols[7].x, rowY, {
        width: cols[7].width,
        align: cols[7].align,
      });
      doc.text(lineTax.toFixed(2), cols[8].x, rowY, {
        width: cols[8].width,
        align: cols[8].align,
      });
      doc.font('Helvetica-Bold').text(Number(item.line_total).toFixed(2), cols[9].x, rowY, {
        width: cols[9].width,
        align: cols[9].align,
      });

      y += rowHeight;
      doc
        .moveTo(pageLeft, y)
        .lineTo(pageRight, y)
        .strokeColor('#e2e8f0')
        .lineWidth(0.5)
        .stroke();
    });

    // -----------------------------------------------------------------------
    // TOTALS + AMOUNT IN WORDS + UPI QR CODE
    // -----------------------------------------------------------------------
    if (y + (qrBuffer ? 220 : 180) > 780) {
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
      .text('AMOUNT IN WORDS (INR)', pageLeft, wordsStartY, { width: 260 });

    doc
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .fillColor('#0f172a')
      .text(amountInIndianWords(invoice.total_amount), pageLeft, wordsStartY + 14, {
        width: 260,
      });

    if (invoice.notes) {
      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .fillColor('#64748b')
        .text('NOTES', pageLeft, doc.y + 10, { width: 260 });
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor('#334155')
        .text(invoice.notes, pageLeft, doc.y + 3, { width: 260 });
    }

    let leftColBottom = doc.y;
    if (qrBuffer) {
      const qrTop = leftColBottom + 12;
      doc.rect(pageLeft, qrTop, 250, 96).strokeColor('#cbd5e1').lineWidth(0.75).stroke();
      doc.image(qrBuffer, pageLeft + 8, qrTop + 8, { width: 80, height: 80 });
      doc
        .font('Helvetica-Bold')
        .fontSize(9)
        .fillColor('#0f172a')
        .text('SCAN & PAY VIA UPI', pageLeft + 98, qrTop + 14, { width: 144 });
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor('#334155')
        .text(`UPI ID: ${business.upi_id}`, pageLeft + 98, qrTop + 30, { width: 144 })
        .text(`Amount: ${fmtCurrency(balanceDue)}`, pageLeft + 98, qrTop + 44, { width: 144 })
        .text(`Ref: ${invoice.invoice_number}`, pageLeft + 98, qrTop + 58, { width: 144 });
      leftColBottom = qrTop + 96;
    }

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

    const discountVal = Number(invoice.discount_amount || 0);
    const preDiscountSubtotal = Number(invoice.subtotal || 0) + discountVal;
    if (discountVal > 0) {
      drawSummaryRow('Subtotal (Before Discount):', fmtCurrency(preDiscountSubtotal));
      drawSummaryRow('Discount:', `-${fmtCurrency(discountVal)}`);
    }
    drawSummaryRow('Taxable value after discount:', fmtCurrency(invoice.subtotal));
    if (isInterstate) {
      drawSummaryRow('IGST:', fmtCurrency(invoice.igst_amount));
    } else {
      drawSummaryRow('CGST:', fmtCurrency(invoice.cgst_amount));
      drawSummaryRow('SGST:', fmtCurrency(invoice.sgst_amount));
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
    drawSummaryRow('Balance Due:', fmtCurrency(balanceDue), true);

    // -----------------------------------------------------------------------
    // FOOTER: Bank Details + Terms & Conditions + Signatory
    // -----------------------------------------------------------------------
    let footerY = Math.max(leftColBottom, sy) + 20;
    const hasBank = Boolean(business?.bank_details && String(business.bank_details).trim());
    const hasTerms = Boolean(
      business?.terms_and_conditions && String(business.terms_and_conditions).trim(),
    );

    if (footerY + (hasBank || hasTerms ? 95 : 40) > 785) {
      doc.addPage();
      footerY = 40;
    }

    if (hasBank || hasTerms) {
      doc
        .moveTo(pageLeft, footerY)
        .lineTo(pageRight, footerY)
        .strokeColor('#cbd5e1')
        .lineWidth(0.75)
        .stroke();
      footerY += 10;

      if (hasBank) {
        doc
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .fillColor('#64748b')
          .text('BANK DETAILS', pageLeft, footerY, { width: 240 });
        doc
          .font('Helvetica')
          .fontSize(8.5)
          .fillColor('#334155')
          .text(String(business.bank_details).trim(), pageLeft, doc.y + 3, { width: 240 });
      }

      const bankBottom = doc.y;
      if (hasTerms) {
        doc
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .fillColor('#64748b')
          .text('TERMS & CONDITIONS', 300, footerY, { width: 255 });
        doc
          .font('Helvetica')
          .fontSize(8)
          .fillColor('#334155')
          .text(String(business.terms_and_conditions).trim(), 300, footerY + 13, {
            width: 255,
          });
      }

      footerY = Math.max(bankBottom, doc.y) + 18;
    }

    if (footerY + 25 > 790) {
      doc.addPage();
      footerY = 40;
    }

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
  });
};

/**
 * Stream a formatted GST Tax Invoice PDF into an Express response.
 */
const streamInvoicePdf = async (res, { invoice, items, business }) => {
  const safeFilename = String(invoice.invoice_number || 'invoice').replace(/[\\/]/g, '-');
  const pdfBuffer = await generateInvoicePdfBuffer({ invoice, items, business });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}.pdf"`);
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
  return res.status(200).send(pdfBuffer);
};

module.exports = {
  buildUpiPaymentUri,
  generateInvoicePdfBuffer,
  streamInvoicePdf,
};
