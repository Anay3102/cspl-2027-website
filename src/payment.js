import { createClient } from '@supabase/supabase-js';
import { config, supabaseConfigured } from './supabase-config.js';
import { isRegistrationReference, parsePaymentStatusResponse } from './payment-status.js';

const supabase = supabaseConfigured
  ? createClient(config.supabaseUrl, config.supabaseAnonKey)
  : null;
const confirmationMessage = 'Thank you! Your payment confirmation request has been submitted. Our admin team will verify your payment and confirm your registration.';
const paymentDetailsMissingMessage = 'The official UPI payment details are not configured. Please contact the CSPL admin team.';
const statusRequestErrorMessage = 'Registration status could not be loaded. Please try again.';
const paymentMethods = document.getElementById('paymentMethods');
const confirmPaymentButton = document.getElementById('confirmPaymentButton');
const paymentNotice = document.getElementById('paymentNotice');
const verificationConfirmation = document.getElementById('verificationConfirmation');
const registrationConfirmed = document.getElementById('registrationConfirmed');
const paymentStatusText = document.getElementById('paymentStatus');
let reference = '';
let registration = null;
let loading = false;
let confirming = false;
let pollTimer = null;

function showNotice(message) {
  paymentNotice.textContent = message;
  paymentNotice.hidden = !message;
}

function makeUpiLink(scheme, path = '') {
  const parameters = new URLSearchParams({
    pa: config.upiId,
    pn: 'Anay Pawar',
    am: '100.00',
    cu: 'INR',
    tn: `CSPL 2027 Registration ${reference}`,
  });
  return `${scheme}:${path}?${parameters.toString()}`;
}

function setupPaymentMethods() {
  const upiId = document.getElementById('upiId');
  const upiQr = document.getElementById('upiQr');
  upiId.textContent = config.upiId;
  document.getElementById('phonePeLink').href = makeUpiLink('phonepe', '//pay');
  document.getElementById('googlePayLink').href = makeUpiLink('gpay', '//upi/pay');
  document.getElementById('paytmLink').href = makeUpiLink('paytmmp', '//pay');
  upiQr.onload = () => {
    upiQr.hidden = false;
  };
  upiQr.onerror = () => {
    upiQr.hidden = true;
    const feedback = document.getElementById('copyFeedback');
    feedback.textContent = 'The official UPI QR code could not be loaded. Use a UPI app option or copy the UPI ID.';
    feedback.classList.add('error');
  };
  upiQr.src = config.upiQrUrl;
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
  paymentMethods.hidden = isVerified;
  verificationConfirmation.hidden = !isVerificationPending;
  registrationConfirmed.hidden = !isVerified;
  confirmPaymentButton.disabled = confirming || isVerificationPending;
  confirmPaymentButton.textContent = isVerificationPending ? 'Confirmation Submitted' : 'I Have Completed Payment';
  if (isVerified) {
    document.getElementById('finalRegistrationId').textContent = registration.registrationId;
    showNotice('');
  } else if (registration.paymentStatus === 'rejected') {
    showNotice(config.upiId && config.upiQrUrl
      ? 'The payment was not verified. If you have now completed the payment, submit a new verification request.'
      : paymentDetailsMissingMessage);
  } else if (paymentNotice.textContent.startsWith('The payment was not verified.')) {
    showNotice(config.upiId && config.upiQrUrl ? '' : paymentDetailsMissingMessage);
  }
  scheduleStatusPolling();
}

async function getStatusRequestErrorMessage(error) {
  if (error?.context instanceof Response) {
    try {
      const body = await error.context.json();
      if (typeof body?.error === 'string') return body.error;
    } catch {
      // Fall back to the SDK error when the response body is not JSON.
    }
  }
  return error?.message || statusRequestErrorMessage;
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
    showNotice(config.upiId && config.upiQrUrl ? '' : paymentDetailsMissingMessage);
    renderRegistration();
  } catch (error) {
    showNotice(await getStatusRequestErrorMessage(error));
  } finally {
    loading = false;
  }
}

async function requestPaymentVerification() {
  if (
    !supabase
    || confirming
    || !registration
    || !['awaiting_payment', 'rejected'].includes(registration.paymentStatus)
  ) return;

  confirming = true;
  confirmPaymentButton.disabled = true;
  showNotice('');
  try {
    const { data, error } = await supabase.functions.invoke('confirm-payment', {
      body: { reference },
    });
    if (error) throw error;
    if (
      data?.submitted !== true
      || !['verification_pending', 'verified'].includes(data.paymentStatus)
    ) {
      throw new Error('The payment confirmation was not accepted. Please try again.');
    }
    if (data.paymentStatus === 'verified') {
      await loadRegistrationStatus();
      return;
    }
    registration.paymentStatus = 'verification_pending';
    renderRegistration();
    verificationConfirmation.textContent = confirmationMessage;
  } catch (error) {
    showNotice(error.message || 'The payment confirmation request could not be submitted. Please try again.');
  } finally {
    confirming = false;
    confirmPaymentButton.disabled = registration?.paymentStatus === 'verification_pending';
  }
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
    feedback.textContent = 'UPI ID copied.';
    feedback.classList.remove('error');
  } catch (error) {
    feedback.textContent = 'Could not copy the UPI ID. Please select and copy it manually.';
    feedback.classList.add('error');
    console.error('Unable to copy the UPI ID.', error);
  }
}

document.getElementById('copyUpiButton').addEventListener('click', copyUpiId);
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

if (config.upiId && config.upiQrUrl && isRegistrationReference(reference)) setupPaymentMethods();
else if (!config.upiId || !config.upiQrUrl) showNotice(paymentDetailsMissingMessage);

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
