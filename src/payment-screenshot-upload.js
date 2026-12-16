import {
  buildPaymentScreenshotStoragePath,
  PAYMENT_SCREENSHOT_BUCKET,
} from '../supabase/functions/_shared/confirm-payment-request.mjs';
import { inspectPaymentScreenshot } from '../supabase/functions/_shared/payment-screenshot.mjs';

export { PAYMENT_SCREENSHOT_BUCKET, inspectPaymentScreenshot };

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} registrationReference
 * @param {File} file
 */
export async function uploadPaymentScreenshotToStorage(supabase, registrationReference, file) {
  const { mimeType, extension } = await inspectPaymentScreenshot(file);
  const storagePath = buildPaymentScreenshotStoragePath(registrationReference, extension);

  const { error } = await supabase.storage.from(PAYMENT_SCREENSHOT_BUCKET).upload(storagePath, file, {
    contentType: mimeType,
    upsert: false,
  });

  if (error) {
    throw new PaymentScreenshotUploadError(mapStorageUploadError(error), error);
  }

  return { storagePath, mimeType, extension };
}

export class PaymentScreenshotUploadError extends Error {
  /**
   * @param {string} message
   * @param {import('@supabase/storage-js').StorageError} [cause]
   */
  constructor(message, cause) {
    super(message);
    this.name = 'PaymentScreenshotUploadError';
    this.cause = cause;
  }
}

/**
 * @param {{ message?: string; statusCode?: string }} error
 */
function mapStorageUploadError(error) {
  const message = error?.message || '';
  const status = String(error?.statusCode || '');

  if (status === '413' || /payload too large|exceeded|maximum|too large/i.test(message)) {
    return 'The payment screenshot must be 5 MB or smaller.';
  }
  if (/mime|type|not allowed/i.test(message)) {
    return 'Upload a JPG, JPEG, PNG, or WEBP screenshot.';
  }
  if (status === '409' || /already exists|duplicate/i.test(message)) {
    return 'That upload conflicted with an existing file. Please try submitting again.';
  }
  if (/policy|denied|unauthorized|not authorized|row-level security/i.test(message)) {
    return 'The payment screenshot could not be uploaded for this registration. Refresh the page and try again.';
  }
  if (/network|fetch|timeout|failed to fetch/i.test(message)) {
    return 'The payment screenshot upload was interrupted. Check your connection and try again.';
  }
  return 'The payment screenshot could not be uploaded. Please try again.';
}