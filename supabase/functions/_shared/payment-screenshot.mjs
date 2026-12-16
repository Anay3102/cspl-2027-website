export const MAX_PAYMENT_SCREENSHOT_BYTES = 5 * 1024 * 1024;

const MIME_TYPES = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

const EXTENSION_TYPES = new Map([
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['png', 'image/png'],
  ['webp', 'image/webp'],
]);

export function hasExpectedSignature(bytes, mimeType) {
  if (mimeType === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return bytes.length >= 8
      && bytes[0] === 0x89
      && bytes[1] === 0x50
      && bytes[2] === 0x4e
      && bytes[3] === 0x47
      && bytes[4] === 0x0d
      && bytes[5] === 0x0a
      && bytes[6] === 0x1a
      && bytes[7] === 0x0a;
  }
  return mimeType === 'image/webp'
    && bytes.length >= 12
    && String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF'
    && String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP';
}

function getScreenshotType(fileName, declaredType) {
  const extension = fileName.split('.').pop()?.toLowerCase() || '';
  const mimeType = EXTENSION_TYPES.get(extension);
  if (!mimeType || (declaredType && declaredType !== mimeType)) {
    throw new Error('Upload a JPG, JPEG, PNG, or WEBP screenshot.');
  }
  return { mimeType, extension: MIME_TYPES.get(mimeType) };
}

export async function inspectPaymentScreenshot(file) {
  if (!file || typeof file.name !== 'string' || typeof file.size !== 'number') {
    throw new Error('Choose a payment screenshot before submitting.');
  }
  if (file.size <= 0) throw new Error('The payment screenshot file is empty.');
  if (file.size > MAX_PAYMENT_SCREENSHOT_BYTES) {
    throw new Error('The payment screenshot must be 5 MB or smaller.');
  }

  const type = getScreenshotType(file.name, file.type);
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!hasExpectedSignature(header, type.mimeType)) {
    throw new Error('The payment screenshot file is not a valid image.');
  }
  return type;
}

export async function encodePaymentScreenshot(file, mimeType) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
}

export function decodePaymentScreenshot(dataUrl) {
  const match = /^data:(image\/jpeg|image\/png|image\/webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) throw new Error('Upload a valid JPG, JPEG, PNG, or WEBP screenshot.');

  const [, mimeType, encoded] = match;
  if (encoded.length % 4 !== 0 || encoded.length > Math.ceil(MAX_PAYMENT_SCREENSHOT_BYTES / 3) * 4) {
    throw new Error('The payment screenshot must be 5 MB or smaller.');
  }

  let binary;
  try {
    binary = atob(encoded);
  } catch {
    throw new Error('The payment screenshot file could not be read.');
  }
  if (!binary.length) throw new Error('The payment screenshot file is empty.');
  if (binary.length > MAX_PAYMENT_SCREENSHOT_BYTES) {
    throw new Error('The payment screenshot must be 5 MB or smaller.');
  }
  if (btoa(binary) !== encoded) {
    throw new Error('Upload a valid JPG, JPEG, PNG, or WEBP screenshot.');
  }

  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  if (!hasExpectedSignature(bytes.subarray(0, 12), mimeType)) {
    throw new Error('The payment screenshot file is not a valid image.');
  }

  return { bytes, mimeType, extension: MIME_TYPES.get(mimeType) };
}
