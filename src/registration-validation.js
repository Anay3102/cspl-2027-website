export function normalizePhone(value) {
  return String(value || '').replace(/\D/g, '');
}

export function validateRegistrationDraft(player) {
  if (!player || typeof player !== 'object') return 'Check the registration details.';
  if (!player.name || player.name.trim().length > 70) return 'Enter a valid full name.';
  if (!Number.isInteger(Number(player.age)) || Number(player.age) < 10 || Number(player.age) > 70) {
    return 'Age must be between 10 and 70.';
  }
  if (!player.address || player.address.trim().length > 220) return 'Enter a valid full address.';
  if (!/^[6-9]\d{9}$/.test(normalizePhone(player.whatsapp))) return 'Enter a valid 10-digit WhatsApp number.';
  if (!['Right Hand', 'Left Hand', 'Nothing'].includes(player.bowling)) {
    return 'Select Right Hand, Left Hand, or Nothing for bowling.';
  }
  if (player.consent !== true) return 'Registration consent is required.';
  return '';
}
