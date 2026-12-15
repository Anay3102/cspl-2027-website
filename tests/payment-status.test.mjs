import test from 'node:test';
import assert from 'node:assert/strict';
import { isRegistrationReference, parsePaymentStatusResponse } from '../src/payment-status.js';

test('accepts only UUIDv4 registration references', () => {
  assert.equal(isRegistrationReference('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isRegistrationReference('550e8400-e29b-11d4-a716-446655440000'), false);
  assert.equal(isRegistrationReference('not-a-reference'), false);
});

test('keeps only payment status for unverified registrations', () => {
  assert.deepEqual(
    parsePaymentStatusResponse({
      paymentStatus: 'verification_pending',
      playerName: 'Private Player',
      registeredAt: '2026-12-14T00:00:00.000Z',
    }),
    { paymentStatus: 'verification_pending' },
  );
});

test('keeps the final registration ID only after verification', () => {
  assert.deepEqual(
    parsePaymentStatusResponse({
      paymentStatus: 'verified',
      registrationId: 'CSPL27-000123',
      playerName: 'Private Player',
    }),
    { paymentStatus: 'verified', registrationId: 'CSPL27-000123' },
  );
});

test('rejects invalid status responses and missing final IDs', () => {
  assert.throws(() => parsePaymentStatusResponse(null), /could not be verified/);
  assert.throws(() => parsePaymentStatusResponse({ paymentStatus: 'unknown' }), /could not be verified/);
  assert.throws(
    () => parsePaymentStatusResponse({ paymentStatus: 'verified', registrationId: '  ' }),
    /valid Registration ID/,
  );
});
