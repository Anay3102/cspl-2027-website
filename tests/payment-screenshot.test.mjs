import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodePaymentScreenshot,
  encodePaymentScreenshot,
  inspectPaymentScreenshot,
  MAX_PAYMENT_SCREENSHOT_BYTES,
} from '../supabase/functions/_shared/payment-screenshot.mjs';
import { parseConfirmPaymentRequest } from '../supabase/functions/_shared/confirm-payment-request.mjs';

const signatures = {
  jpg: [0xff, 0xd8, 0xff, 0x00],
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  webp: [0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50],
};

function dataUrl(type, bytes) {
  return `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;
}

test('decodes supported screenshot formats and detects their storage types', () => {
  for (const [extension, mimeType] of [['jpg', 'image/jpeg'], ['png', 'image/png'], ['webp', 'image/webp']]) {
    const result = decodePaymentScreenshot(dataUrl(mimeType, signatures[extension]));
    assert.equal(result.mimeType, mimeType);
    assert.equal(result.extension, extension);
    assert.deepEqual([...result.bytes], signatures[extension]);
  }
});

test('legacy base64 encoding round-trips for validation helpers only', async () => {
  const file = new Blob([Uint8Array.from(signatures.png)]);
  const encoded = await encodePaymentScreenshot(file, 'image/png');
  const decoded = decodePaymentScreenshot(encoded);
  assert.equal(decoded.mimeType, 'image/png');
  assert.deepEqual([...decoded.bytes], signatures.png);
  assert.throws(
    () => parseConfirmPaymentRequest({
      reference: 'a3f1c2d4-5e6f-4789-a012-3456789abcde',
      paymentScreenshot: encoded,
    }),
    /स्टोरेज/,
  );
});

test('validates screenshot filename, MIME type, size, and image signature', async () => {
  const image = {
    name: 'receipt.jpeg',
    type: 'image/jpeg',
    size: signatures.jpg.length,
    slice: () => new Blob([Uint8Array.from(signatures.jpg)]),
  };
  assert.deepEqual(await inspectPaymentScreenshot(image), { mimeType: 'image/jpeg', extension: 'jpg' });

  await assert.rejects(inspectPaymentScreenshot({ ...image, name: 'receipt.gif' }), /JPG, JPEG, PNG, or WEBP/);
  await assert.rejects(inspectPaymentScreenshot({ ...image, type: 'image/png' }), /JPG, JPEG, PNG, or WEBP/);
  await assert.rejects(inspectPaymentScreenshot({ ...image, size: MAX_PAYMENT_SCREENSHOT_BYTES + 1 }), /5 MB or smaller/);
  await assert.rejects(inspectPaymentScreenshot({ ...image, slice: () => new Blob(['not an image']) }), /not a valid image/);
});

test('rejects malformed, oversized, and unsupported screenshot data URLs', () => {
  assert.throws(() => decodePaymentScreenshot('data:image/gif;base64,AAAA'), /valid JPG, JPEG, PNG, or WEBP/);
  assert.throws(
    () => decodePaymentScreenshot(dataUrl('image/jpeg', [0xff, 0xd8, 0xff]).replace('image/jpeg', 'image/png')),
    /not a valid image/,
  );
  const oversized = Buffer.alloc(MAX_PAYMENT_SCREENSHOT_BYTES + 1, 0);
  oversized.set(signatures.jpg, 0);
  assert.throws(() => decodePaymentScreenshot(dataUrl('image/jpeg', oversized)), /5 MB or smaller/);
});
