import { createClient } from 'npm:@supabase/supabase-js@2';
import { readBodyLimited } from '../_shared/read-body.mjs';
import { hasExpectedSignature } from '../_shared/payment-screenshot.mjs';
import {
  assertStoredScreenshotWithinLimit,
  ConfirmPaymentRequestError,
  parseConfirmPaymentRequest,
  PAYMENT_SCREENSHOT_BUCKET,
} from '../_shared/confirm-payment-request.mjs';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const MAX_JSON_BODY_BYTES = 16 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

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

async function verifyStoredScreenshot(
  supabase: ReturnType<typeof createClient>,
  path: string,
) {
  const { data, error } = await supabase.storage.from(PAYMENT_SCREENSHOT_BUCKET).download(path);
  if (error || !data) {
    throw new ConfirmPaymentRequestError(
      'पेमेंट स्क्रीनशॉट सापडला नाही. कृपया पुन्हा अपलोड करा आणि सबमिट करा.',
      400,
    );
  }

  assertStoredScreenshotWithinLimit(data.size);

  const mimeType = data.type || '';
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new ConfirmPaymentRequestError('वैध JPG, JPEG, PNG किंवा WEBP स्क्रीनशॉट अपलोड करा.', 400);
  }

  const bytes = new Uint8Array(await data.arrayBuffer());
  if (!hasExpectedSignature(bytes.subarray(0, 12), mimeType)) {
    throw new ConfirmPaymentRequestError('पेमेंट स्क्रीनशॉट वैध प्रतिमा नाही.', 400);
  }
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
    const bodyText = await readBodyLimited(request, MAX_JSON_BODY_BYTES);
    if (bodyText === null) {
      return respond(413, {
        error: 'पेमेंट विनंती खूप मोठी आहे. फक्त स्टोरेज पाथ पाठवा, प्रतिमा डेटा नाही.',
      });
    }
    const parsed: unknown = JSON.parse(bodyText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return respond(400, { error: 'पेमेंट विनंती वाचता आली नाही.' });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return respond(400, { error: 'पेमेंट विनंती वाचता आली नाही.' });
  }

  let reference: string;
  let paymentScreenshotPath: string;
  try {
    ({ reference, paymentScreenshotPath } = parseConfirmPaymentRequest(body));
  } catch (error) {
    if (error instanceof ConfirmPaymentRequestError) {
      return respond(error.status, { error: error.message });
    }
    return respond(400, { error: 'पेमेंट विनंती वाचता आली नाही.' });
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

  try {
    await verifyStoredScreenshot(supabase, paymentScreenshotPath);
  } catch (error) {
    if (error instanceof ConfirmPaymentRequestError) {
      return respond(error.status, { error: error.message });
    }
    return respond(400, { error: 'पेमेंट स्क्रीनशॉट तपासता आला नाही.' });
  }

  const { data: paymentStatus, error } = await supabase.rpc('request_payment_verification', {
    p_registration_ref: reference,
    p_payment_screenshot_path: paymentScreenshotPath,
  });
  if (error) {
    await removeUploadedScreenshot(supabase, paymentScreenshotPath);
    if (error.code === 'P0002') return respond(404, { error: 'नोंदणी सापडली नाही.' });
    if (error.code === 'P0001') {
      return respond(409, { error: 'पेमेंट माहिती आधीच सबमिट केली आहे किंवा पडताळणी पूर्ण झाली आहे.' });
    }
    console.error('Payment verification request failed.', error.code);
    return respond(503, { error: 'पेमेंट विनंती जतन करता आली नाही. कृपया पुन्हा प्रयत्न करा.' });
  }
  if (paymentStatus !== 'verification_pending') {
    await removeUploadedScreenshot(supabase, paymentScreenshotPath);
    console.error('Payment verification function returned an unexpected status.');
    return respond(503, { error: 'पेमेंट विनंतीची स्थिती निश्चित करता आली नाही. कृपया पुन्हा प्रयत्न करा.' });
  }

  return respond(200, {
    submitted: true,
    paymentStatus,
  });
});