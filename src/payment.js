import { createClient } from '@supabase/supabase-js';
import upiQrUrl from '../assets/upi-qr.jpeg';
import {
  inspectPaymentScreenshot,
  PAYMENT_SCREENSHOT_BUCKET,
  uploadPaymentScreenshotToStorage,
  PaymentScreenshotUploadError,
} from './payment-screenshot-upload.js';
import { config, supabaseConfigured } from './supabase-config.js';
import { isRegistrationReference, parsePaymentStatusResponse } from './payment-status.js';

const supabase = supabaseConfigured
  ? createClient(config.supabaseUrl, config.supabaseAnonKey)
  : null;
const paymentDetailsMissingMessage = 'The official UPI payment details are not configured. Please contact the CSPL admin team.';
const statusRequestErrorMessage = 'Registration status could not be loaded. Please try again.';
const paymentMethods = document.getElementById('paymentMethods');
const confirmPaymentButton = document.getElementById('confirmPaymentButton');
const paymentNotice = document.getElementById('paymentNotice');
const registrationConfirmed = document.getElementById('registrationConfirmed');
const paymentStatusText = document.getElementById('paymentStatus');
const paymentScreenshotInput = document.getElementById('paymentScreenshot');
const paymentScreenshotPreview = document.getElementById('paymentScreenshotPreview');
let reference = '';
let registration = null;
let loading = false;
let confirming = false;
let pollTimer = null;
let selectedPaymentScreenshot = null;
let selectedScreenshotMimeType = '';
let screenshotPreviewUrl = '';
let screenshotSelectionSequence = 0;

function showNotice(message) {
  paymentNotice.textContent = message;
  paymentNotice.hidden = !message;
}

function setupPaymentMethods() {
  const upiId = document.getElementById('upiId');
  const upiQr = document.getElementById('upiQr');
  const upiQrUnavailable = document.getElementById('upiQrUnavailable');
  upiId.textContent = config.upiId;
  upiQr.onload = () => {
    upiQr.hidden = false;
    upiQrUnavailable.hidden = true;
  };
  upiQr.onerror = () => {
    upiQr.hidden = true;
    upiQrUnavailable.hidden = false;
  };
  upiQr.src = upiQrUrl;
}

function updateConfirmationControls() {
  const isVerificationPending = registration?.paymentStatus === 'verification_pending';
  const canSubmit = ['awaiting_payment', 'rejected'].includes(registration?.paymentStatus);
  confirmPaymentButton.disabled = confirming || !canSubmit || !selectedPaymentScreenshot;
  paymentScreenshotInput.disabled = confirming || isVerificationPending;
}

async function handlePaymentScreenshotChange() {
  const sequence = ++screenshotSelectionSequence;
  const file = paymentScreenshotInput.files?.[0] || null;
  selectedPaymentScreenshot = null;
  selectedScreenshotMimeType = '';
  if (screenshotPreviewUrl) URL.revokeObjectURL(screenshotPreviewUrl);
  screenshotPreviewUrl = '';
  paymentScreenshotPreview.removeAttribute('src');
  paymentScreenshotPreview.hidden = true;
  updateConfirmationControls();
  if (!file) return;

  let candidatePreviewUrl = '';
  try {
    const type = await inspectPaymentScreenshot(file);
    candidatePreviewUrl = URL.createObjectURL(file);
    paymentScreenshotPreview.src = candidatePreviewUrl;
    await paymentScreenshotPreview.decode();
    if (sequence !== screenshotSelectionSequence) {
      URL.revokeObjectURL(candidatePreviewUrl);
      return;
    }
    selectedPaymentScreenshot = file;
    selectedScreenshotMimeType = type.mimeType;
    screenshotPreviewUrl = candidatePreviewUrl;
    paymentScreenshotPreview.hidden = false;
    showNotice('');
  } catch (error) {
    if (candidatePreviewUrl) URL.revokeObjectURL(candidatePreviewUrl);
    if (sequence !== screenshotSelectionSequence) return;
    paymentScreenshotPreview.removeAttribute('src');
    paymentScreenshotInput.value = '';
    showNotice(error.message || 'Choose a valid payment screenshot before submitting.');
  }
  updateConfirmationControls();
}

function statusLabel(status) {
  if (status === 'verification_pending') return 'Payment Verification Pending';
  if (status === 'verified') return 'Payment Verified';
  if (status === 'rejected') return 'Payment Rejected';
  return 'Awaiting Payment';
}

function renderRegistration() {
  if (!registration) return;
  document.getElementById('registrationReference').textContent = reference;
  paymentStatusText.textContent = statusLabel(registration.paymentStatus);

  const isVerified = registration.paymentStatus === 'verified';
  const isVerificationPending = registration.paymentStatus === 'verification_pending';
  paymentMethods.hidden = isVerified || isVerificationPending;
  registrationConfirmed.hidden = !isVerified;
  confirmPaymentButton.textContent = isVerificationPending ? 'Confirmation Submitted' : 'I Have Completed Payment';
  updateConfirmationControls();
  if (isVerified) {
    document.getElementById('finalRegistrationId').textContent = registration.registrationId;
    showNotice('');
  } else if (registration.paymentStatus === 'rejected') {
    showNotice(config.upiId
      ? 'The payment was not verified. If you have now completed the payment, submit a new verification request.'
      : paymentDetailsMissingMessage);
  } else if (paymentNotice.textContent.startsWith('The payment was not verified.')) {
    showNotice(config.upiId ? '' : paymentDetailsMissingMessage);
  }
  scheduleStatusPolling();
}

async function getInvokeErrorMessage(error, fallback) {
  if (error?.context instanceof Response) {
    const { status } = error.context;
    if (status === 413) {
      return 'The payment request was too large. Please refresh the page and submit again.';
    }
    try {
      const body = await error.context.json();
      if (typeof body?.error === 'string') return body.error;
    } catch {
      // Fall back to the SDK error when the response body is not JSON.
    }
  }
  return error?.message || fallback;
}

async function getStatusRequestErrorMessage(error) {
  return getInvokeErrorMessage(error, statusRequestErrorMessage);
}

function scheduleStatusPolling() {
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
  if (registration?.paymentStatus === 'verification_pending') {
    pollTimer = window.setInterval(() => loadRegistrationStatus(), 30000);
  }
}

async function loadRegistrationStatus() {
  if (!supabase || !reference || loading) return;
  loading = true;
  try {
    const { data, error } = await supabase.functions.invoke('get-registration-status', {
      body: { reference },
    });
    if (error) throw error;
    registration = parsePaymentStatusResponse(data);
    showNotice(config.upiId ? '' : paymentDetailsMissingMessage);
    renderRegistration();
  } catch (error) {
    showNotice(await getStatusRequestErrorMessage(error));
  } finally {
    loading = false;
  }
}

async function requestPaymentVerification() {
  if (!selectedPaymentScreenshot) {
    showNotice('Upload a valid payment screenshot before submitting.');
    return;
  }
  if (
    !supabase
    || confirming
    || !registration
    || !['awaiting_payment', 'rejected'].includes(registration.paymentStatus)
  ) return;

  confirming = true;
  updateConfirmationControls();
  showNotice('');
  let uploadedStoragePath = '';
  try {
    const uploadResult = await uploadPaymentScreenshotToStorage(
      supabase,
      reference,
      selectedPaymentScreenshot,
    );
    uploadedStoragePath = uploadResult.storagePath;

    const { data, error } = await supabase.functions.invoke('confirm-payment', {
      body: {
        reference,
        paymentScreenshotPath: uploadedStoragePath,
      },
    });
    if (error) throw error;
    if (data?.submitted !== true || data.paymentStatus !== 'verification_pending') {
      throw new Error('The payment confirmation was not accepted. Please try again.');
    }
    uploadedStoragePath = '';
    registration.paymentStatus = 'verification_pending';
    window.location.replace('./payment-success.html');
  } catch (error) {
    showNotice(await getPaymentSubmissionErrorMessage(error));
  } finally {
    if (uploadedStoragePath) {
      supabase.storage.from(PAYMENT_SCREENSHOT_BUCKET).remove([uploadedStoragePath]).catch(removeError => {
        console.warn('Unable to remove an unclaimed payment screenshot after a failed submission.', removeError);
      });
    }
    confirming = false;
    updateConfirmationControls();
  }
}

async function getPaymentSubmissionErrorMessage(error) {
  if (error instanceof PaymentScreenshotUploadError) {
    return error.message;
  }
  const invokeMessage = await getInvokeErrorMessage(
    error,
    'The payment confirmation request could not be submitted. Please try again.',
  );
  return invokeMessage;
}

async function copyUpiId() {
  const value = config.upiId;
  const feedback = document.getElementById('copyFeedback');
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
    } else {
      const input = document.createElement('textarea');
      input.value = value;
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.appendChild(input);
      input.select();
      const copied = document.execCommand('copy');
      input.remove();
      if (!copied) throw new Error('Clipboard access is unavailable.');
    }
    feedback.textContent = 'UPI ID copied successfully';
    feedback.classList.remove('error');
  } catch (error) {
    feedback.textContent = 'Could not copy the UPI ID. Please select and copy it manually.';
    feedback.classList.add('error');
    console.error('Unable to copy the UPI ID.', error);
  }
}

document.getElementById('copyUpiButton').addEventListener('click', copyUpiId);
paymentScreenshotInput.addEventListener('change', handlePaymentScreenshotChange);
confirmPaymentButton.addEventListener('click', requestPaymentVerification);
document.getElementById('refreshStatusButton').addEventListener('click', loadRegistrationStatus);

const pageUrl = new URL(window.location.href);
reference = pageUrl.searchParams.get('ref') || '';
if (!reference) {
  try {
    reference = window.localStorage.getItem('cspl-payment-reference') || '';
  } catch (error) {
    console.warn('Unable to read a saved payment reference.', error);
  }
}

if (config.upiId && isRegistrationReference(reference)) setupPaymentMethods();
else if (!config.upiId) showNotice(paymentDetailsMissingMessage);

if (!supabase) {
  showNotice('Supabase is not configured. Please contact the CSPL admin team.');
} else if (!isRegistrationReference(reference)) {
  showNotice('A valid registration reference is required to view this payment page.');
} else {
  let referenceSaved = false;
  try {
    window.localStorage.setItem('cspl-payment-reference', reference);
    referenceSaved = true;
  } catch (error) {
    console.warn('Unable to save the payment reference locally.', error);
  }
  if (referenceSaved && pageUrl.searchParams.has('ref')) {
    pageUrl.searchParams.delete('ref');
    window.history.replaceState(null, '', pageUrl);
  }
  loadRegistrationStatus();
}
