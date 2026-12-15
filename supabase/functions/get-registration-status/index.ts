import { createClient } from 'npm:@supabase/supabase-js@2';
import { readBodyLimited } from '../_shared/read-body.mjs';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const MAX_BODY_BYTES = 4096;
const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const paymentStatuses = new Set(['awaiting_payment', 'verification_pending', 'verified', 'rejected']);

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function hashIp(ip: string, secret: string): Promise<string> {
  const data = new TextEncoder().encode(`${secret}:registration-status:${ip}`);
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
    console.error('Registration status function is missing required server secrets.');
    return respond(503, { error: 'नोंदणी स्थिती सध्या पाहता येत नाही. कृपया पुन्हा प्रयत्न करा.' });
  }

  const forwardedFor = request.headers.get('x-forwarded-for');
  const clientIp = forwardedFor?.split(',')[0]?.trim();
  if (!clientIp || clientIp.length > 128) {
    return respond(503, { error: 'नोंदणी स्थिती सुरक्षितपणे तपासता आली नाही. कृपया पुन्हा प्रयत्न करा.' });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const ipHash = await hashIp(clientIp, rateLimitSecret);
  const { data: allowed, error: limitError } = await supabase.rpc('consume_public_status_limit', {
    p_ip_hash: ipHash,
  });
  if (limitError) {
    console.error('Registration status rate limit check failed.', limitError.code);
    return respond(503, { error: 'नोंदणी स्थिती तात्पुरती अनुपलब्ध आहे. कृपया पुन्हा प्रयत्न करा.' });
  }
  if (allowed !== true) {
    return respond(429, { error: 'पेमेंट स्थिती वारंवार तपासली गेली. कृपया एक मिनिटानंतर पुन्हा प्रयत्न करा.' });
  }

  let reference: unknown;
  try {
    const bodyText = await readBodyLimited(request, MAX_BODY_BYTES);
    if (bodyText === null) {
      return respond(413, { error: 'नोंदणी संदर्भ खूप मोठा आहे.' });
    }
    const body: unknown = JSON.parse(bodyText);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return respond(400, { error: 'नोंदणी संदर्भ वाचता आला नाही.' });
    }
    reference = (body as Record<string, unknown>).reference;
  } catch {
    return respond(400, { error: 'नोंदणी संदर्भ वाचता आला नाही.' });
  }
  if (typeof reference !== 'string' || !UUID_V4_PATTERN.test(reference)) {
    return respond(400, { error: 'वैध नोंदणी संदर्भ आवश्यक आहे.' });
  }

  const { data: registration, error } = await supabase
    .from('registrations')
    .select('registration_id, payment_status')
    .eq('id', reference)
    .maybeSingle();
  if (error) {
    console.error('Registration status lookup failed.', error.code);
    return respond(503, { error: 'नोंदणी स्थिती सध्या पाहता येत नाही. कृपया पुन्हा प्रयत्न करा.' });
  }
  if (!registration) return respond(404, { error: 'नोंदणी सापडली नाही.' });
  if (!paymentStatuses.has(registration.payment_status)) {
    console.error('Registration has an unexpected payment status.');
    return respond(503, { error: 'नोंदणी स्थिती सध्या पाहता येत नाही. कृपया आयोजकांशी संपर्क साधा.' });
  }

  if (registration.payment_status === 'verified') {
    if (
      typeof registration.registration_id !== 'string'
      || registration.registration_id.trim().length === 0
      || registration.registration_id.length > 50
    ) {
      console.error('Verified registration is missing its registration ID.');
      return respond(503, { error: 'नोंदणी स्थिती सध्या पाहता येत नाही. कृपया आयोजकांशी संपर्क साधा.' });
    }
    return respond(200, {
      paymentStatus: registration.payment_status,
      registrationId: registration.registration_id,
    });
  }

  return respond(200, { paymentStatus: registration.payment_status });
});
