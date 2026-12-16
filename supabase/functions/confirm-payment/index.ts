import { createClient } from 'npm:@supabase/supabase-js@2';
import { readBodyLimited } from '../_shared/read-body.mjs';
import { decodePaymentScreenshot } from '../_shared/payment-screenshot.mjs';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 7 * 1024 * 1024;
const PAYMENT_SCREENSHOT_BUCKET = 'payment-screenshots';

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function removeUploadedScreenshot(supabase: ReturnType<typeof createClient>, path: string) {
  const { error } = await supabase.storage.from(PAYMENT_SCREENSHOT_BUCKET).remove([path]);
  if (error) console.error('Unable to remove an unclaimed payment screenshot.', error.message);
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

  let body: Record<string, unknown>;
  try {
    const bodyText = await readBodyLimited(request, MAX_BODY_BYTES);
    if (bodyText === null) {
      return respond(413, { error: 'पेमेंट स्क्रीनशॉट ५ MB किंवा त्यापेक्षा कमी असणे आवश्यक आहे.' });
    }
    const parsed: unknown = JSON.parse(bodyText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return respond(400, { error: 'पेमेंट विनंती वाचता आली नाही.' });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return respond(400, { error: 'पेमेंट विनंती वाचता आली नाही.' });
  }

  const { reference, paymentScreenshot } = body;
  if (typeof reference !== 'string' || !UUID_V4_PATTERN.test(reference)) {
    return respond(400, { error: 'वैध नोंदणी संदर्भ आवश्यक आहे.' });
  }
  if (typeof paymentScreenshot !== 'string') {
    return respond(400, { error: 'पेमेंट करण्याचा स्क्रीनशॉट अपलोड करणे आवश्यक आहे.' });
  }

  let screenshot: ReturnType<typeof decodePaymentScreenshot>;
  try {
    screenshot = decodePaymentScreenshot(paymentScreenshot);
  } catch (error) {
    return respond(400, { error: error instanceof Error ? error.message : 'वैध स्क्रीनशॉट अपलोड करा.' });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: registration, error: registrationError } = await supabase
    .from('registrations')
    .select('payment_status')
    .eq('id', reference)
    .maybeSingle();
  if (registrationError) {
    console.error('Payment submission status lookup failed.', registrationError.code);
    return respond(503, { error: 'पेमेंट विनंतीची स्थिती तपासता आली नाही. कृपया पुन्हा प्रयत्न करा.' });
  }
  if (!registration) return respond(404, { error: 'नोंदणी सापडली नाही.' });
  if (!['awaiting_payment', 'rejected'].includes(registration.payment_status)) {
    return respond(409, { error: 'पेमेंट माहिती आधीच सबमिट केली आहे किंवा पडताळणी पूर्ण झाली आहे.' });
  }

  const screenshotPath = `${reference}/${crypto.randomUUID()}.${screenshot.extension}`;
  const { error: uploadError } = await supabase.storage
    .from(PAYMENT_SCREENSHOT_BUCKET)
    .upload(screenshotPath, screenshot.bytes, {
      contentType: screenshot.mimeType,
      upsert: false,
    });
  if (uploadError) {
    console.error('Payment screenshot upload failed.', uploadError.message);
    return respond(502, { error: 'पेमेंट स्क्रीनशॉट सुरक्षितपणे जतन करता आला नाही. कृपया पुन्हा प्रयत्न करा.' });
  }

  const { data: paymentStatus, error } = await supabase.rpc('request_payment_verification', {
    p_registration_ref: reference,
    p_payment_screenshot_path: screenshotPath,
  });
  if (error) {
    await removeUploadedScreenshot(supabase, screenshotPath);
    if (error.code === 'P0002') return respond(404, { error: 'नोंदणी सापडली नाही.' });
    if (error.code === 'P0001') {
      return respond(409, { error: 'पेमेंट माहिती आधीच सबमिट केली आहे किंवा पडताळणी पूर्ण झाली आहे.' });
    }
    console.error('Payment verification request failed.', error.code);
    return respond(503, { error: 'पेमेंट विनंती जतन करता आली नाही. कृपया पुन्हा प्रयत्न करा.' });
  }
  if (!['verification_pending', 'verified'].includes(paymentStatus)) {
    await removeUploadedScreenshot(supabase, screenshotPath);
    console.error('Payment verification function returned an unexpected status.');
    return respond(503, { error: 'पेमेंट विनंतीची स्थिती निश्चित करता आली नाही. कृपया पुन्हा प्रयत्न करा.' });
  }
  if (paymentStatus !== 'verification_pending') {
    await removeUploadedScreenshot(supabase, screenshotPath);
  }

  return respond(200, {
    submitted: true,
    paymentStatus,
  });
});
