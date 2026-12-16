import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPaymentScreenshotStoragePath,
  ConfirmPaymentRequestError,
  parseConfirmPaymentRequest,
  validatePaymentScreenshotPath,
} from '../supabase/functions/_shared/confirm-payment-request.mjs';

const reference = 'a3f1c2d4-5e6f-4789-a012-3456789abcde';
const foreignReference = 'b4e2d3e5-6f7a-4890-b123-456789abcdef';
const fileId = '11111111-2222-4333-8444-555555555555';

test('parseConfirmPaymentRequest accepts a storage path and rejects legacy base64 payloads', () => {
  const path = `${reference}/${fileId}.png`;
  assert.deepEqual(parseConfirmPaymentRequest({ reference, paymentScreenshotPath: path }), {
    reference,
    paymentScreenshotPath: path,
  });

  assert.throws(
    () => parseConfirmPaymentRequest({ reference, paymentScreenshot: 'data:image/png;base64,AAAA' }),
    error => {
      assert.ok(error instanceof ConfirmPaymentRequestError);
      assert.equal(error.status, 400);
      return /स्टोरेज/.test(error.message);
    },
  );

  assert.throws(
    () => parseConfirmPaymentRequest({ reference, paymentScreenshot: 'not-a-data-url' }),
    /संदर्भ पाठवणे आवश्यक/,
  );
});

test('validatePaymentScreenshotPath rejects invalid and cross-registration paths', () => {
  const validPath = `${reference}/${fileId}.jpg`;
  validatePaymentScreenshotPath(reference, validPath);

  assert.throws(
    () => validatePaymentScreenshotPath(reference, `${foreignReference}/${fileId}.jpg`),
    /संबंधित नाही/,
  );
  assert.throws(
    () => validatePaymentScreenshotPath(reference, 'not-a-valid-path'),
    /वैध पेमेंट स्क्रीनशॉट/,
  );
});

test('buildPaymentScreenshotStoragePath creates a registration-scoped unique path', () => {
  const path = buildPaymentScreenshotStoragePath(reference, 'webp', () => fileId);
  assert.equal(path, `${reference}/${fileId}.webp`);
});

test('parseConfirmPaymentRequest rejects missing screenshot reference', () => {
  assert.throws(
    () => parseConfirmPaymentRequest({ reference }),
    /स्क्रीनशॉट स्टोरेज पाथ/,
  );
});