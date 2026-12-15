import { createClient } from 'npm:@supabase/supabase-js@2';
import { readBodyLimited } from '../_shared/read-body.mjs';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 4096;

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return respond(405, { error: 'Only POST requests are accepted.' });

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    console.error('Payment confirmation function is missing Supabase server secrets.');
    return respond(503, { error: 'पेमेंट विनंती सध्या पाठवता येत नाही. कृपया आयोजकांशी संपर्क साधा.' });
  }

  let reference: unknown;
  try {
    const bodyText = await readBodyLimited(request, MAX_BODY_BYTES);
    if (bodyText === null) {
      return respond(413, { error: 'पेमेंट विनंती खूप मोठी आहे.' });
    }
    reference = (JSON.parse(bodyText) as Record<string, unknown>).reference;
  } catch {
    return respond(400, { error: 'नोंदणी संदर्भ वाचता आला नाही.' });
  }
  if (typeof reference !== 'string' || !UUID_V4_PATTERN.test(reference)) {
    return respond(400, { error: 'वैध नोंदणी संदर्भ आवश्यक आहे.' });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: paymentStatus, error } = await supabase.rpc('request_payment_verification', {
    p_registration_ref: reference,
  });
  if (error) {
    if (error.code === 'P0002') return respond(404, { error: 'नोंदणी सापडली नाही.' });
    console.error('Payment verification request failed.', error.code);
    return respond(503, { error: 'पेमेंट विनंती जतन करता आली नाही. कृपया पुन्हा प्रयत्न करा.' });
  }
  if (!['verification_pending', 'verified'].includes(paymentStatus)) {
    console.error('Payment verification function returned an unexpected status.');
    return respond(503, { error: 'पेमेंट विनंतीची स्थिती निश्चित करता आली नाही. कृपया पुन्हा प्रयत्न करा.' });
  }

  return respond(200, {
    submitted: true,
    paymentStatus,
  });
});
