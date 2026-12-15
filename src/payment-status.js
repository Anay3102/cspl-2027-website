const PAYMENT_STATUSES = new Set([
  'awaiting_payment',
  'verification_pending',
  'verified',
  'rejected',
]);
const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isRegistrationReference(value) {
  return typeof value === 'string' && UUID_V4_PATTERN.test(value);
}

export function parsePaymentStatusResponse(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || !PAYMENT_STATUSES.has(data.paymentStatus)) {
    throw new Error('The registration status response could not be verified.');
  }

  if (data.paymentStatus === 'verified') {
    if (
      typeof data.registrationId !== 'string'
      || data.registrationId.trim().length === 0
      || data.registrationId.length > 50
    ) {
      throw new Error('Payment is verified, but a valid Registration ID is not available. Please contact the CSPL admin team.');
    }
    return { paymentStatus: data.paymentStatus, registrationId: data.registrationId };
  }

  return { paymentStatus: data.paymentStatus };
}
