import test from 'node:test';
import assert from 'node:assert/strict';
import { overlaps, validDate, validStay } from './logic.js';

test('la salida permite una entrada ese mismo día', () => {
  assert.equal(overlaps('2027-01-01', '2027-01-05', '2027-01-05', '2027-01-10'), false);
});

test('rechaza superposiciones parciales y totales', () => {
  assert.equal(overlaps('2027-01-01', '2027-01-05', '2027-01-04', '2027-01-06'), true);
  assert.equal(overlaps('2027-01-01', '2027-01-05', '2027-01-02', '2027-01-04'), true);
});

test('valida fechas reales y estadías positivas', () => {
  assert.equal(validDate('2027-02-29'), false);
  assert.equal(validDate('2028-02-29'), true);
  assert.equal(validStay('2027-01-05', '2027-01-05'), false);
  assert.equal(validStay('2027-01-05', '2027-01-06'), true);
});
