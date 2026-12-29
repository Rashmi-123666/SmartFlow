import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parsePositiveIntId,
  cleanText,
  isValidEmail,
  validatePassword,
  isValidTimezone,
  parseNonNegativeAmount,
  validateEnumValue,
  formatMoneyWithCurrency,
} from '../../server/utils/validation.js';

describe('validation utilities unit tests', () => {
  it('parses only strictly positive integer IDs', () => {
    assert.equal(parsePositiveIntId(1), 1);
    assert.equal(parsePositiveIntId('42'), 42);
    assert.equal(parsePositiveIntId(0), null);
    assert.equal(parsePositiveIntId(-5), null);
    assert.equal(parsePositiveIntId('3.14'), null);
    assert.equal(parsePositiveIntId('abc'), null);
    assert.equal(parsePositiveIntId(''), null);
    assert.equal(parsePositiveIntId(null), null);
  });

  it('trims and truncates text safely', () => {
    assert.equal(cleanText('  hello world  ', 20), 'hello world');
    assert.equal(cleanText('abcdef', 3), 'abc');
    assert.equal(cleanText(null), '');
    assert.equal(cleanText(undefined), '');
  });

  it('validates email addresses strictly', () => {
    assert.equal(isValidEmail('user@example.com'), true);
    assert.equal(isValidEmail('  team+crm@sub.domain.co  '), true);
    assert.equal(isValidEmail('missing-at.com'), false);
    assert.equal(isValidEmail('user@nodomain'), false);
    assert.equal(isValidEmail('user @example.com'), false);
    assert.equal(isValidEmail(''), false);
  });

  it('enforces password type, min length 8, and bcrypt 72 UTF-8 byte limit', () => {
    assert.equal(validatePassword('StrongPass123!'), null);
    assert.match(validatePassword(12345678), /text value/i);
    assert.match(validatePassword('short'), /at least 8/i);
    assert.equal(validatePassword('a'.repeat(72)), null);
    assert.match(validatePassword('a'.repeat(73)), /72 bytes/i);
    // 25 multibyte characters (3 bytes each = 75 UTF-8 bytes) must be rejected
    assert.match(validatePassword('₹'.repeat(25)), /72 bytes/i);
  });

  it('validates IANA timezone strings', () => {
    assert.equal(isValidTimezone('UTC'), true);
    assert.equal(isValidTimezone('Asia/Kolkata'), true);
    assert.equal(isValidTimezone('America/New_York'), true);
    assert.equal(isValidTimezone('Not/A_Timezone'), false);
    assert.equal(isValidTimezone(''), false);
    assert.equal(isValidTimezone('A'.repeat(81)), false);
  });

  it('parses non-negative monetary amounts and rejects negative or NaN values', () => {
    assert.deepEqual(parseNonNegativeAmount(undefined, { defaultValue: 0 }), { ok: true, value: 0 });
    assert.deepEqual(parseNonNegativeAmount('', { defaultValue: 10 }), { ok: true, value: 10 });
    assert.deepEqual(parseNonNegativeAmount('1234.567', { fieldName: 'Lead value' }), { ok: true, value: 1234.57 });
    assert.deepEqual(parseNonNegativeAmount(0), { ok: true, value: 0 });
    assert.equal(parseNonNegativeAmount(-1, { fieldName: 'Deal value' }).ok, false);
    assert.equal(parseNonNegativeAmount('abc', { fieldName: 'Deal value' }).ok, false);
    assert.equal(parseNonNegativeAmount(Infinity, { fieldName: 'Deal value' }).ok, false);
  });

  it('validates enum values strictly without silent coercion', () => {
    const allowed = new Set(['New', 'Won', 'Lost']);
    assert.deepEqual(validateEnumValue('Won', allowed, { fieldName: 'Stage' }), { ok: true, value: 'Won' });
    assert.deepEqual(validateEnumValue('', allowed, { defaultValue: 'New', fieldName: 'Stage' }), { ok: true, value: 'New' });
    assert.equal(validateEnumValue('', allowed, { required: true, fieldName: 'Stage' }).ok, false);
    const bad = validateEnumValue('Bogus', allowed, { fieldName: 'Stage' });
    assert.equal(bad.ok, false);
    assert.match(bad.error, /Invalid stage/i);
  });

  it('formats monetary amounts with workspace currency symbol', () => {
    assert.equal(formatMoneyWithCurrency(25000, 'USD'), '$25,000');
    assert.equal(formatMoneyWithCurrency(25000, 'INR'), '₹25,000');
    assert.equal(formatMoneyWithCurrency(1234.5, 'EUR'), '€1,234.5');
    assert.equal(formatMoneyWithCurrency(99, 'GBP'), '£99');
    assert.equal(formatMoneyWithCurrency(10, 'UNKNOWN'), '$10');
  });
});
