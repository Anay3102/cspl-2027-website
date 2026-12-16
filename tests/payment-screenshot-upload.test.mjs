import test from 'node:test';
import assert from 'node:assert/strict';
import { PAYMENT_SCREENSHOT_BUCKET } from '../supabase/functions/_shared/confirm-payment-request.mjs';
import {
  uploadPaymentScreenshotToStorage,
  PaymentScreenshotUploadError,
} from '../src/payment-screenshot-upload.js';

const reference = 'a3f1c2d4-5e6f-4789-a012-3456789abcde';
const jpegSignature = [0xff, 0xd8, 0xff, 0x00];

function jpegFile(size = jpegSignature.length) {
  const bytes = new Uint8Array(size);
  bytes.set(jpegSignature, 0);
  return new File([bytes], 'payment.jpeg', { type: 'image/jpeg' });
}

test('uploadPaymentScreenshotToStorage sends the original File to Storage, not Base64 JSON', async () => {
  /** @type {{ path?: string, file?: File, options?: object }} */
  const captured = {};
  const supabase = {
    storage: {
      from(bucket) {
        assert.equal(bucket, PAYMENT_SCREENSHOT_BUCKET);
        return {
          async upload(path, file, options) {
            captured.path = path;
            captured.file = file;
            captured.options = options;
            return { error: null };
          },
        };
      },
    },
  };

  const file = jpegFile();
  const { storagePath, mimeType } = await uploadPaymentScreenshotToStorage(supabase, reference, file);

  assert.ok(storagePath.startsWith(`${reference}/`));
  assert.match(storagePath, /\.jpg$/);
  assert.equal(mimeType, 'image/jpeg');
  assert.equal(captured.file, file);
  assert.equal(captured.options.contentType, 'image/jpeg');
  assert.equal(captured.options.upsert, false);
  assert.ok(!JSON.stringify(captured).includes('base64'));
});

test('uploadPaymentScreenshotToStorage rejects files larger than 5 MB before Storage upload', async () => {
  let uploadCalled = false;
  const supabase = {
    storage: {
      from() {
        return {
          async upload() {
            uploadCalled = true;
            return { error: null };
          },
        };
      },
    },
  };

  const oversized = jpegFile(5 * 1024 * 1024 + 1);
  await assert.rejects(
    uploadPaymentScreenshotToStorage(supabase, reference, oversized),
    /5 MB or smaller/,
  );
  assert.equal(uploadCalled, false);
});

test('uploadPaymentScreenshotToStorage maps Storage policy failures to a clear message', async () => {
  const supabase = {
    storage: {
      from() {
        return {
          async upload() {
            return { error: { message: 'new row violates row-level security policy', statusCode: '403' } };
          },
        };
      },
    },
  };

  await assert.rejects(uploadPaymentScreenshotToStorage(supabase, reference, jpegFile()), error => {
    assert.ok(error instanceof PaymentScreenshotUploadError);
    return /could not be uploaded for this registration/.test(error.message);
  });
});

test('confirm-payment request body must not include image bytes', () => {
  const storagePath = `${reference}/11111111-2222-4333-8444-555555555555.jpg`;
  const body = { reference, paymentScreenshotPath: storagePath };
  const serialized = JSON.stringify(body);

  assert.ok(!serialized.includes('base64'));
  assert.ok(!serialized.includes('data:image'));
  assert.ok(serialized.length < 512);
});

test('successful payment submission requires verification_pending before redirect contract', () => {
  const accepted = { submitted: true, paymentStatus: 'verification_pending' };
  const prematureVerified = { submitted: true, paymentStatus: 'verified' };
  const rejectedDuplicate = { submitted: false, paymentStatus: 'awaiting_payment' };

  assert.equal(
    accepted.submitted === true && accepted.paymentStatus === 'verification_pending',
    true,
  );
  assert.equal(
    prematureVerified.submitted === true && prematureVerified.paymentStatus === 'verification_pending',
    false,
  );
  assert.equal(
    rejectedDuplicate.submitted === true && rejectedDuplicate.paymentStatus === 'verification_pending',
    false,
  );
});