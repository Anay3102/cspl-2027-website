import upiQrAsset from '../assets/upi-qr.jpeg';

const env = import.meta.env;

export const config = Object.freeze({
  supabaseUrl: env.VITE_SUPABASE_URL || '',
  supabaseAnonKey: env.VITE_SUPABASE_ANON_KEY || '',
  upiId: env.VITE_UPI_ID || 'pawaranay50-2@okicici',
  upiQrUrl: env.VITE_UPI_QR_URL || upiQrAsset,
});

export const supabaseConfigured = Boolean(
  config.supabaseUrl.startsWith('https://')
  && config.supabaseAnonKey
  && !config.supabaseAnonKey.includes('YOUR_')
  && !config.supabaseUrl.includes('YOUR_PROJECT_ID'),
);
