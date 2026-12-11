const nodemailer = require('nodemailer');
const { AppError } = require('./apiResponse');

/**
 * Check whether minimum SMTP configuration env vars are set.
 */
const isSmtpConfigured = () =>
  Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_HOST.trim() &&
      process.env.SMTP_USER &&
      process.env.SMTP_USER.trim() &&
      process.env.SMTP_PASS &&
      process.env.SMTP_PASS.trim(),
  );

/**
 * Send a GST invoice email with the PDF attachment via Nodemailer SMTP.
 */
const sendInvoiceEmail = async ({ to, invoice, business, pdfBuffer }) => {
  if (!isSmtpConfigured()) {
    throw new AppError('Email delivery is not configured on the server', 503);
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST.trim(),
    port: Number(process.env.SMTP_PORT) || 587,
    secure: String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true',
    auth: {
      user: process.env.SMTP_USER.trim(),
      pass: process.env.SMTP_PASS,
    },
  });

  const safeFilename = String(invoice.invoice_number || 'invoice').replace(/[\\/]/g, '-');
  const businessName = business?.business_name || 'GST Billing';
  const fromAddress = (process.env.SMTP_FROM || process.env.SMTP_USER).trim();
  const totalAmount = Number(invoice.total_amount || 0).toFixed(2);
  const balanceDue = Number(invoice.balance_due || 0).toFixed(2);

  await transporter.sendMail({
    from: `"${businessName}" <${fromAddress}>`,
    to,
    subject: `GST Tax Invoice ${invoice.invoice_number} from ${businessName}`,
    text: [
      `Dear ${invoice.customer_name || 'Customer'},`,
      '',
      `Please find attached GST Tax Invoice ${invoice.invoice_number} dated ${String(invoice.invoice_date || '').slice(0, 10)}.`,
      `Grand Total: Rs. ${totalAmount}`,
      `Balance Due: Rs. ${balanceDue}`,
      business?.upi_id && Number(balanceDue) > 0 ? `UPI ID for payment: ${business.upi_id}` : '',
      '',
      `Regards,`,
      businessName,
    ]
      .filter(Boolean)
      .join('\n'),
    attachments: [
      {
        filename: `${safeFilename}.pdf`,
        content: pdfBuffer,
        contentType: 'application/pdf',
      },
    ],
  });
};

module.exports = {
  isSmtpConfigured,
  sendInvoiceEmail,
};
