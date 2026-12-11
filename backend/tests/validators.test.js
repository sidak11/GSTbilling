const {
  validateOptionalGstin,
  validateRequiredGstin,
  validateGstinStateMatch,
  validateHsnCode,
  validateGstRate,
} = require('../src/utils/validators');

describe('Input Validators (GSTIN, Checksum, State Match, HSN, GST Slabs)', () => {
  it('accepts valid 15-character GSTIN with valid Mod-36 checksum', () => {
    expect(validateOptionalGstin('27aabca1234f1z9')).toBe('27AABCA1234F1Z9');
    expect(validateRequiredGstin('29AABCK9012H1ZJ')).toBe('29AABCK9012H1ZJ');
    expect(validateOptionalGstin('')).toBeNull();
  });

  it('rejects malformed GSTIN formats', () => {
    expect(() => validateOptionalGstin('INVALID123')).toThrow(/15-character format/i);
    expect(() => validateRequiredGstin('')).toThrow(/required/i);
  });

  it('rejects GSTIN with an invalid check digit (checksum failure)', () => {
    // 27AABCA1234F1Z9 is valid; changing last check character to 8 must fail checksum
    expect(() => validateOptionalGstin('27AABCA1234F1Z8')).toThrow(/check digit is invalid/i);
  });

  it('validates GSTIN first 2 digits match customer/supplier state_code', () => {
    expect(() => validateGstinStateMatch('29AABCK9012H1ZJ', '29')).not.toThrow();
    expect(() => validateGstinStateMatch(null, '27')).not.toThrow();
    expect(() => validateGstinStateMatch('29AABCK9012H1ZJ', '27')).toThrow(/must match state code/i);
  });

  it('validates 4 to 8 digit HSN/SAC codes', () => {
    expect(validateHsnCode('85285200')).toBe('85285200');
    expect(validateHsnCode('998314')).toBe('998314');
    expect(() => validateHsnCode('123')).toThrow(/4 to 8 digits/i);
    expect(() => validateHsnCode('8528ABCD')).toThrow(/4 to 8 digits/i);
  });

  it('allows only Indian GST slabs (0, 5, 12, 18, 28)', () => {
    for (const slab of [0, 5, 12, 18, 28]) {
      expect(validateGstRate(slab)).toBe(slab);
    }
    for (const invalid of [3, 10, 14, 40, -5, '']) {
      expect(() => validateGstRate(invalid)).toThrow(/0, 5, 12, 18, 28/);
    }
  });
});
