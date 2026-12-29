import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeCsvCell, buildCsv, sanitizeCsvFilename } from '../../server/utils/csv.js';

describe('csv utility unit tests', () => {
  it('escapes commas, double quotes, and newlines per RFC 4180', () => {
    assert.equal(sanitizeCsvCell('Acme, Inc.'), '"Acme, Inc."');
    assert.equal(sanitizeCsvCell('He said "hello"'), '"He said ""hello"""');
    assert.equal(sanitizeCsvCell('Line 1\nLine 2'), '"Line 1\nLine 2"');
    assert.equal(sanitizeCsvCell('Line 1\r\nLine 2'), '"Line 1\r\nLine 2"');
    assert.equal(sanitizeCsvCell(null), '');
    assert.equal(sanitizeCsvCell(undefined), '');
    assert.equal(sanitizeCsvCell(true), 'true');
  });

  it('neutralizes formula-injection prefixes for string cells while preserving finite numbers', () => {
    assert.equal(sanitizeCsvCell('=CMD("calc")'), '"\'=CMD(""calc"")"');
    assert.equal(sanitizeCsvCell('+1+1'), "'+1+1");
    assert.equal(sanitizeCsvCell('-2+3'), "'-2+3");
    assert.equal(sanitizeCsvCell('@SUM(A1:A5)'), "'@SUM(A1:A5)");
    assert.equal(sanitizeCsvCell(' =1+1'), "' =1+1");
    assert.equal(sanitizeCsvCell('\t=1+1'), "'\t=1+1");
    assert.equal(sanitizeCsvCell('\r=1+1'), '"\'\r=1+1"');

    // Finite numbers stay numeric so spreadsheets do not treat negative values as text formulas
    assert.equal(sanitizeCsvCell(-50), '-50');
    assert.equal(sanitizeCsvCell(0), '0');
    assert.equal(sanitizeCsvCell(1250.75), '1250.75');
    assert.equal(sanitizeCsvCell(Number.NaN), '');
  });

  it('builds CRLF-delimited CSV output with function value extractors', () => {
    const csv = buildCsv({
      headers: [
        { key: 'name', label: 'Name' },
        { key: 'amount', label: 'Amount' },
        { label: 'Note', value: (row) => row.meta.note },
      ],
      rows: [
        { name: 'Priya, Nair', amount: 8500, meta: { note: '=HYPERLINK("http://evil")' } },
        { name: 'Alex', amount: -200, meta: { note: 'Plain "quote"' } },
      ],
    });
    const lines = csv.split('\r\n');
    assert.equal(lines.length, 3);
    assert.equal(lines[0], 'Name,Amount,Note');
    assert.equal(lines[1], '"Priya, Nair",8500,"\'=HYPERLINK(""http://evil"")"');
    assert.equal(lines[2], 'Alex,-200,"Plain ""quote"""');
  });

  it('sanitizes download filenames safely', () => {
    assert.equal(sanitizeCsvFilename('customers export / 2026'), 'customers-export-2026.csv');
    assert.equal(sanitizeCsvFilename('report.CSV'), 'report.CSV');
    assert.equal(sanitizeCsvFilename('   '), 'export.csv');
  });
});
