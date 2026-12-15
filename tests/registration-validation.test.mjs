import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone, validateRegistrationDraft } from '../src/registration-validation.js';

const validPlayer = {
  name: 'Test Player',
  age: 24,
  address: 'Chhatrapati Shivaji Chowk, Urun-Ishwarpur',
  whatsapp: '9876543210',
  bowling: 'Right Hand',
  consent: true,
};

test('normalizes phone number input to digits only', () => {
  assert.equal(normalizePhone('(987) 654-3210'), '9876543210');
});

test('accepts a complete registration draft without payment fields', () => {
  assert.equal(validateRegistrationDraft(validPlayer), '');
});

test('rejects invalid phone numbers', () => {
  assert.match(validateRegistrationDraft({ ...validPlayer, whatsapp: '123' }), /WhatsApp/);
});

test('allows only the three bowling choices', () => {
  for (const bowling of ['Right Hand', 'Left Hand', 'Nothing']) {
    assert.equal(validateRegistrationDraft({ ...validPlayer, bowling }), '');
  }
  assert.match(validateRegistrationDraft({ ...validPlayer, bowling: 'Fast' }), /Right Hand, Left Hand, or Nothing/);
});

test('requires explicit registration consent', () => {
  assert.match(validateRegistrationDraft({ ...validPlayer, consent: false }), /consent/);
});
