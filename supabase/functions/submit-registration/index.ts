import { createClient } from 'npm:@supabase/supabase-js@2';
import { readBodyLimited } from '../_shared/read-body.mjs';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const MAX_BODY_BYTES = 7 * 1024 * 1024;
const allowedRoles = new Set(['Batter', 'Bowler', 'All-rounder', 'Wicketkeeper']);
const allowedBattingHands = new Set(['Right Hand', 'Left Hand']);
const allowedBowlingTypes = new Set(['Right Hand', 'Left Hand', 'Nothing']);
const allowedKitSizes = new Set(['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']);

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function cleanText(value: unknown, maximum: number): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.trim();
  return cleaned.length > 0 && cleaned.length <= maximum ? cleaned : null;
}

function jpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const frameMarkers = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  let offset = 2;

  while (offset + 3 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    while (bytes[offset] === 0xff) offset += 1;
    const marker = bytes[offset];
    offset += 1;
    if (marker === 0xd9 || marker === 0xda) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 1 >= bytes.length) return null;
    const length = (bytes[offset] << 8) | bytes[offset + 1];
    if (length < 2 || offset + length > bytes.length) return null;
    if (frameMarkers.has(marker)) {
      if (length < 7) return null;
      return {
        height: (bytes[offset + 3] << 8) | bytes[offset + 4],
        width: (bytes[offset + 5] << 8) | bytes[offset + 6],
      };
    }
    offset += length;
  }
  return null;
}

async function hashIp(ip: string, secret: string): Promise<string> {
  const data = new TextEncoder().encode(`${secret}:${ip}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return respond(405, { error: 'Only POST requests are accepted.' });

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const rateLimitSecret = Deno.env.get('REGISTRATION_RATE_LIMIT_SECRET');
  if (!supabaseUrl || !serviceRoleKey || !rateLimitSecret || rateLimitSecret.length < 32) {
    console.error('Registration function is missing required server secrets.');
    return respond(503, { error: 'Registration is not available right now. Please contact the organizers.' });
  }

  const forwardedFor = request.headers.get('x-forwarded-for');
  const clientIp = forwardedFor?.split(',')[0]?.trim();
  if (!clientIp || clientIp.length > 128) {
    return respond(503, { error: 'The registration request could not be securely checked. Please try again.' });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const ipHash = await hashIp(clientIp, rateLimitSecret);
  const { data: allowed, error: limitError } = await supabase.rpc('consume_public_registration_limit', {
    p_ip_hash: ipHash,
  });
  if (limitError) {
    console.error('Registration rate limit check failed.', limitError.code);
    return respond(503, { error: 'Registration is temporarily unavailable. Please try again later.' });
  }
  if (allowed !== true) return respond(429, { error: 'Too many registration attempts from this network. Please try again in one hour.' });

  let body: unknown;
  try {
    const bodyText = await readBodyLimited(request, MAX_BODY_BYTES);
    if (bodyText === null) return respond(413, { error: 'The registration request is too large.' });
    body = JSON.parse(bodyText);
  } catch {
    return respond(400, { error: 'The registration details could not be read.' });
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return respond(400, { error: 'Registration details are incomplete.' });
  }
  const player = (body as Record<string, unknown>).player as Record<string, unknown> | undefined;
  if (!player || typeof player !== 'object' || Array.isArray(player)) {
    return respond(400, { error: 'Registration details are incomplete.' });
  }

  const name = cleanText(player.name, 70);
  const age = Number(player.age);
  const address = cleanText(player.address, 220);
  const whatsapp = typeof player.whatsapp === 'string' ? player.whatsapp.replace(/\D/g, '') : '';
  const role = cleanText(player.role, 20);
  const battingHand = cleanText(player.battingHand, 20);
  const bowlingType = cleanText(player.bowling, 30);
  const kitSize = cleanText(player.kitSize, 5);

  if (!name || !Number.isInteger(age) || age < 10 || age > 70 || !address) {
    return respond(400, { error: 'Check the name, age, and address.' });
  }
  if (!/^[6-9]\d{9}$/.test(whatsapp)) return respond(400, { error: 'Enter a valid 10-digit WhatsApp number.' });
  if (!role || !allowedRoles.has(role) || !battingHand || !allowedBattingHands.has(battingHand)) {
    return respond(400, { error: 'Check the player role and batting hand.' });
  }
  if (!bowlingType || !allowedBowlingTypes.has(bowlingType)) {
    return respond(400, { error: 'Select Right Hand, Left Hand, or Nothing for bowling.' });
  }
  if (!kitSize || !allowedKitSizes.has(kitSize)) return respond(400, { error: 'Check the jersey / kit size.' });
  if (player.consent !== true) return respond(400, { error: 'Registration consent is required.' });

  const photoDataUrl = player.photoDataUrl;
  if (typeof photoDataUrl !== 'string' || !photoDataUrl.startsWith('data:image/jpeg;base64,')) {
    return respond(400, { error: 'Upload a 512 × 512 JPG photo.' });
  }
  const encodedPhoto = photoDataUrl.slice('data:image/jpeg;base64,'.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encodedPhoto) || encodedPhoto.length > Math.ceil(MAX_PHOTO_BYTES * 4 / 3)) {
    return respond(400, { error: 'The photo must be 5 MB or smaller.' });
  }

  let photoBytes: Uint8Array;
  try {
    const binary = atob(encodedPhoto);
    photoBytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  } catch {
    return respond(400, { error: 'The photo file could not be read.' });
  }
  if (!photoBytes.length || photoBytes.length > MAX_PHOTO_BYTES) {
    return respond(400, { error: 'The photo must be 5 MB or smaller.' });
  }
  const dimensions = jpegDimensions(photoBytes);
  if (dimensions?.width !== 512 || dimensions.height !== 512) {
    return respond(400, { error: 'The photo could not be prepared as a 512 × 512 image. Please choose another photo.' });
  }

  const photoPath = `${crypto.randomUUID()}.jpg`;
  const { error: uploadError } = await supabase.storage
    .from('player-photos')
    .upload(photoPath, photoBytes, { contentType: 'image/jpeg', upsert: false });
  if (uploadError) {
    console.error('Registration photo upload failed.', uploadError.message);
    return respond(502, { error: 'The photo could not be stored securely. Please try again.' });
  }

  const photoUrl = `${supabaseUrl}/storage/v1/object/authenticated/player-photos/${photoPath}`;
  const { data: registration, error: insertError } = await supabase
    .from('registrations')
    .insert({
      name,
      age,
      address,
      whatsapp,
      role,
      batting_hand: battingHand,
      bowling_type: bowlingType,
      kit_size: kitSize,
      photo_path: photoPath,
      photo_url: photoUrl,
      payment_status: 'awaiting_payment',
      consent_accepted_at: new Date().toISOString(),
    })
    .select('id, registered_at')
    .single();

  if (insertError) {
    const { error: cleanupError } = await supabase.storage.from('player-photos').remove([photoPath]);
    if (cleanupError) console.error('Unable to remove an unclaimed registration photo.', cleanupError.message);
    if (insertError.code === '23505') {
      return respond(409, { error: 'This WhatsApp number is already registered.' });
    }
    console.error('Registration database insert failed.', insertError.code);
    return respond(500, { error: 'The registration could not be saved. Please try again or contact the organizers.' });
  }

  return respond(201, {
    submitted: true,
    paymentStatus: 'awaiting_payment',
    registrationReference: registration.id,
    registeredAt: registration.registered_at,
  });
});
