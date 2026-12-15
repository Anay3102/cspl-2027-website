import { createClient } from '@supabase/supabase-js';
import logoUrl from '../assets/cspl-2027-logo.png';
import { config, supabaseConfigured } from './supabase-config.js';
import { normalizePhone, validateRegistrationDraft } from './registration-validation.js';

const supabase = supabaseConfigured
  ? createClient(config.supabaseUrl, config.supabaseAnonKey)
  : null;
const nav = document.getElementById('nav');
document.getElementById('menuBtn').onclick = () => nav.classList.toggle('open');
nav.querySelectorAll('a').forEach(link => {
  link.onclick = () => nav.classList.remove('open');
});

const playerForm = document.getElementById('playerForm');
const bowlingSelect = document.getElementById('bowling');
const insightTitle = document.getElementById('insightTitle');
const insightText = document.getElementById('insightText');
const insightTags = document.getElementById('insightTags');
const photoInput = document.getElementById('photo');
const photoPreview = document.getElementById('photoPreview');
const photoIcon = document.getElementById('photoIcon');
const formStatus = document.getElementById('formStatus');
const submitButton = document.getElementById('paySubmitButton');
let processedPhoto = null;
let previewUrl = null;
let submitting = false;

function showFormMessage(message, isError = false) {
  formStatus.textContent = message;
  formStatus.classList.toggle('error', isError);
}

function updatePlayerInsights() {
  const roleElement = document.getElementById('role');
  const role = roleElement.value ? roleElement.selectedOptions[0].textContent : '';
  const battingHand = playerForm.querySelector('input[name="battingHand"]:checked');
  const bowling = bowlingSelect.value;
  const bowlingLabel = bowlingSelect.selectedOptions[0].textContent;
  const details = [];
  if (role) details.push(`Role: ${role}`);
  if (battingHand) details.push(`Batting hand: ${battingHand.nextElementSibling.textContent}`);
  if (bowling) details.push(`Bowling: ${bowlingLabel}`);
  insightTitle.textContent = role ? `${role} profile overview` : 'Your player profile is taking shape';
  insightText.textContent = details.length
    ? `${details.join('. ')}. This overview reflects your selections; it is not an AI prediction or performance rating.`
    : 'Choose your role and cricket details. This overview reflects your selections; it is not an AI prediction or performance rating.';
  insightTags.replaceChildren();
  details.forEach(detail => {
    const tag = document.createElement('span');
    tag.textContent = detail;
    insightTags.appendChild(tag);
  });
}

playerForm.addEventListener('change', () => {
  updatePlayerInsights();
});
playerForm.addEventListener('input', updatePlayerInsights);
updatePlayerInsights();

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(value, maximum));
}

async function findPhotoCrop(image) {
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  let centerX = image.naturalWidth / 2;
  let centerY = image.naturalHeight / 2;
  if (typeof window.FaceDetector === 'function') {
    try {
      const detector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 1 });
      const [face] = await detector.detect(image);
      if (face?.boundingBox) {
        centerX = face.boundingBox.x + face.boundingBox.width / 2;
        centerY = face.boundingBox.y + face.boundingBox.height / 2;
      }
    } catch {
      // Some browsers expose FaceDetector without providing a working implementation.
    }
  }
  return {
    side,
    x: clamp(centerX - side / 2, 0, image.naturalWidth - side),
    y: clamp(centerY - side / 2, 0, image.naturalHeight - side),
  };
}

function canvasToJpeg(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('The photo could not be processed. Please choose another image.'));
    }, 'image/jpeg', 0.9);
  });
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const sourceUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(sourceUrl);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(sourceUrl);
      reject(new Error('The photo could not be opened. Choose a valid JPG, PNG, or WEBP image.'));
    };
    image.src = sourceUrl;
  });
}

photoInput.addEventListener('change', async () => {
  processedPhoto = null;
  photoPreview.style.display = 'none';
  photoIcon.style.display = 'block';
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = null;
  const file = photoInput.files?.[0];
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) {
    showFormMessage('The original photo must be 5 MB or smaller.', true);
    photoInput.value = '';
    return;
  }
  if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type.toLowerCase())) {
    showFormMessage('Upload a JPG, JPEG, PNG, or WEBP photo.', true);
    photoInput.value = '';
    return;
  }

  try {
    const image = await loadImage(file);
    const crop = await findPhotoCrop(image);
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The photo could not be processed.');
    context.drawImage(image, crop.x, crop.y, crop.side, crop.side, 0, 0, 512, 512);
    processedPhoto = await canvasToJpeg(canvas);
    previewUrl = URL.createObjectURL(processedPhoto);
    photoPreview.src = previewUrl;
    photoPreview.style.display = 'block';
    photoIcon.style.display = 'none';
    showFormMessage('');
  } catch (error) {
    photoInput.value = '';
    showFormMessage(error.message || 'The photo could not be processed.', true);
  }
});

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('The photo could not be prepared for upload.'));
    reader.readAsDataURL(blob);
  });
}

function getRegistrationDraft() {
  const fields = Object.fromEntries(new FormData(playerForm).entries());
  const player = {
    name: fields.name.trim(),
    age: Number(fields.age),
    address: fields.address.trim(),
    whatsapp: normalizePhone(fields.whatsapp),
    role: fields.role,
    battingHand: fields.battingHand,
    bowling: fields.bowling,
    kitSize: fields.kitSize,
    consent: playerForm.querySelector('input[name="consent"]').checked,
  };
  return player;
}

async function submitRegistration(player) {
  const photoDataUrl = await blobToDataUrl(processedPhoto);
  const { data, error } = await supabase.functions.invoke('submit-registration', {
    body: { player: { ...player, photoDataUrl } },
  });
  if (!error) {
    if (
      data?.submitted === true
      && data.paymentStatus === 'awaiting_payment'
      && typeof data.registrationReference === 'string'
      && data.registrationReference
    ) return data;
    throw new Error('Supabase did not confirm that your registration was saved. Please try again.');
  }

  if (error.context instanceof Response) {
    try {
      const responseBody = await error.context.json();
      if (responseBody.error) throw new Error(responseBody.error);
    } catch (responseError) {
      if (responseError instanceof Error && responseError.message !== 'Unexpected end of JSON input') throw responseError;
    }
  }
  throw new Error(error.message || 'Your registration could not be submitted. Please try again.');
}

playerForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (submitting) return;
  if (!playerForm.reportValidity()) return;
  if (!supabase) {
    showFormMessage('Registration is temporarily unavailable. Please contact the organizers.', true);
    return;
  }
  if (!processedPhoto) {
    showFormMessage('Upload a player photo before submitting the form.', true);
    return;
  }
  const player = getRegistrationDraft();
  const validationError = validateRegistrationDraft(player);
  if (validationError) {
    showFormMessage(validationError, true);
    return;
  }

  submitting = true;
  submitButton.disabled = true;
  playerForm.setAttribute('aria-busy', 'true');
  showFormMessage('Saving your registration securely…');
  try {
    const registration = await submitRegistration(player);
    const registrationReference = registration.registrationReference;
    const paymentUrl = new URL('./payment.html', window.location.href);
    paymentUrl.searchParams.set('ref', registrationReference);
    try {
      window.localStorage.setItem('cspl-payment-reference', registrationReference);
    } catch (error) {
      console.warn('Unable to persist the payment reference in local storage.', error);
    }
    playerForm.reset();
    processedPhoto = null;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    photoPreview.removeAttribute('src');
    photoPreview.style.display = 'none';
    photoIcon.style.display = 'block';
    updatePlayerInsights();
    window.location.assign(paymentUrl);
  } catch (error) {
    showFormMessage(error.message || 'Your registration could not be saved. Please try again.', true);
  } finally {
    submitting = false;
    playerForm.removeAttribute('aria-busy');
    submitButton.disabled = !supabase;
  }
});

const logo = document.querySelector('.logo-card img');
if (logo) logo.src = logoUrl;
