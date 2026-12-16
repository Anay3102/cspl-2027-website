import { MAX_PAYMENT_SCREENSHOT_BYTES } from './payment-screenshot.mjs';

export const PAYMENT_SCREENSHOT_BUCKET = 'payment-screenshots';
export const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const PAYMENT_SCREENSHOT_PATH_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/i;

const LEGACY_BASE64_KEYS = ['paymentScreenshot', 'payment_screenshot'];

/**
 * @param {unknown} body
 * @returns {{ reference: string, paymentScreenshotPath: string }}
 */
export function parseConfirmPaymentRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ConfirmPaymentRequestError('पेमेंट विनंती वाचता आली नाही.', 400);
  }

  for (const legacyKey of LEGACY_BASE64_KEYS) {
    if (legacyKey in body) {
      const value = body[legacyKey];
      if (typeof value === 'string' && value.startsWith('data:image/')) {
        throw new ConfirmPaymentRequestError(
          'पेमेंट स्क्रीनशॉट आधी स्टोरेजमध्ये अपलोड करणे आवश्यक आहे. कृपया वेबसाइट रीफ्रेश करा आणि पुन्हा प्रयत्न करा.',
          400,
        );
      }
      throw new ConfirmPaymentRequestError(
        'पेमेंट स्क्रीनशॉट संदर्भ पाठवणे आवश्यक आहे, प्रतिमा डेटा नाही.',
        400,
      );
    }
  }

  const reference = body.reference;
  const paymentScreenshotPath = body.paymentScreenshotPath ?? body.payment_screenshot_path;

  if (typeof reference !== 'string' || !UUID_V4_PATTERN.test(reference)) {
    throw new ConfirmPaymentRequestError('वैध नोंदणी संदर्भ आवश्यक आहे.', 400);
  }
  if (typeof paymentScreenshotPath !== 'string' || paymentScreenshotPath.trim() === '') {
    throw new ConfirmPaymentRequestError('पेमेंट स्क्रीनशॉट स्टोरेज पाथ आवश्यक आहे.', 400);
  }

  validatePaymentScreenshotPath(reference, paymentScreenshotPath);

  return { reference, paymentScreenshotPath };
}

export function validatePaymentScreenshotPath(reference, paymentScreenshotPath) {
  if (!PAYMENT_SCREENSHOT_PATH_PATTERN.test(paymentScreenshotPath)) {
    throw new ConfirmPaymentRequestError('वैध पेमेंट स्क्रीनशॉट स्टोरेज पाथ आवश्यक आहे.', 400);
  }
  const pathRegistrationRef = paymentScreenshotPath.split('/')[0];
  if (pathRegistrationRef !== reference) {
    throw new ConfirmPaymentRequestError('पेमेंट स्क्रीनशॉट या नोंदणीशी संबंधित नाही.', 403);
  }
}

/**
 * @param {string} registrationReference
 * @param {'jpg' | 'png' | 'webp'} extension
 * @param {() => string} [createUuid]
 */
export function buildPaymentScreenshotStoragePath(
  registrationReference,
  extension,
  createUuid = () => crypto.randomUUID(),
) {
  if (typeof registrationReference !== 'string' || !UUID_V4_PATTERN.test(registrationReference)) {
    throw new Error('A valid registration reference is required.');
  }
  if (!['jpg', 'png', 'webp'].includes(extension)) {
    throw new Error('A valid screenshot extension is required.');
  }
  const path = `${registrationReference}/${createUuid()}.${extension}`;
  validatePaymentScreenshotPath(registrationReference, path);
  return path;
}

export function assertStoredScreenshotWithinLimit(byteLength) {
  if (!Number.isFinite(byteLength) || byteLength <= 0) {
    throw new ConfirmPaymentRequestError('पेमेंट स्क्रीनशॉट फाइल रिकामी आहे.', 400);
  }
  if (byteLength > MAX_PAYMENT_SCREENSHOT_BYTES) {
    throw new ConfirmPaymentRequestError('पेमेंट स्क्रीनशॉट ५ MB किंवा त्यापेक्षा कमी असणे आवश्यक आहे.', 400);
  }
}

export class ConfirmPaymentRequestError extends Error {
  /**
   * @param {string} message
   * @param {number} status
   */
  constructor(message, status) {
    super(message);
    this.name = 'ConfirmPaymentRequestError';
    this.status = status;
  }
}