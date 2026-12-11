const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

const twoDigitWords = (n) => {
  if (n === 0) return '';
  if (n < 20) return ONES[n];
  const ten = Math.floor(n / 10);
  const unit = n % 10;
  return unit ? `${TENS[ten]} ${ONES[unit]}` : TENS[ten];
};

const threeDigitWords = (n) => {
  if (n === 0) return '';
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  const parts = [];
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);
  if (rest > 0) parts.push(twoDigitWords(rest));
  return parts.join(' ');
};

const integerToIndianWords = (num) => {
  if (num === 0) return 'Zero';

  const parts = [];
  let remaining = Math.floor(num);

  const crore = Math.floor(remaining / 10000000);
  remaining %= 10000000;
  if (crore > 0) {
    // Recursively handle >= 100 crore cleanly
    const croreWords = crore >= 100 ? integerToIndianWords(crore) : twoDigitWords(crore);
    parts.push(`${croreWords} Crore`);
  }

  const lakh = Math.floor(remaining / 100000);
  remaining %= 100000;
  if (lakh > 0) {
    parts.push(`${twoDigitWords(lakh)} Lakh`);
  }

  const thousand = Math.floor(remaining / 1000);
  remaining %= 1000;
  if (thousand > 0) {
    parts.push(`${twoDigitWords(thousand)} Thousand`);
  }

  if (remaining > 0) {
    parts.push(threeDigitWords(remaining));
  }

  return parts.join(' ');
};

/**
 * Convert a numeric rupee amount into Indian currency words.
 * Example: 36580.00 -> "Rupees Thirty Six Thousand Five Hundred Eighty Only"
 */
const amountInIndianWords = (amount) => {
  const safeAmount = Math.max(0, Number(amount) || 0);
  const totalPaise = Math.round(safeAmount * 100);
  const rupees = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;

  const rupeeText = `Rupees ${integerToIndianWords(rupees)}`;
  if (paise > 0) {
    return `${rupeeText} and ${twoDigitWords(paise)} Paise Only`;
  }
  return `${rupeeText} Only`;
};

module.exports = { amountInIndianWords };
