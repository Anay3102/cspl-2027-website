export const PLAYER_REPORT_TITLE = 'CSPL 2027 – Cricket Sports Premier League';
export const PLAYER_REPORT_SUBTITLE = 'Registered Players Report';

export const PLAYER_REPORT_COLUMNS = Object.freeze([
  'Sr. No.',
  'Photo',
  'Player Name',
  'Registration ID',
  'Mobile Number',
  'Playing Role',
  'Batting Style',
  'Bowling Style',
  'Payment Status',
  'Registration Date',
]);

export const PLAYER_REPORT_COLUMN_WIDTHS = Object.freeze([8, 13, 28, 21, 18, 20, 18, 20, 30, 24]);

export const PLAYER_REPORT_COLORS = Object.freeze({
  navy: '17324F',
  gold: 'C8A449',
  white: 'FFFFFF',
  ink: '25364A',
  border: 'CBD5E1',
  alternate: 'F1F5F9',
});

const paymentStatusLabels = Object.freeze({
  awaiting_payment: 'Awaiting Payment',
  verification_pending: 'Payment Verification Pending',
  verified: 'Payment Verified',
  rejected: 'Rejected',
});

export function formatReportBowling(record) {
  if (!record?.bowling_type) return '';
  if (record.bowling_type === 'Do not bowl') return 'Nothing';
  if (['Right Hand', 'Left Hand', 'Nothing'].includes(record.bowling_type)) {
    return record.bowling_type;
  }
  return record.bowling_arm
    ? `${record.bowling_arm} ${record.bowling_type}`
    : record.bowling_type;
}

function formatReportDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString('en-IN', { dateStyle: 'medium' });
}

export function getPlayerReportValues(record, index) {
  return [
    index + 1,
    '',
    record?.name ?? '',
    record?.registration_id ?? '',
    record?.whatsapp ?? '',
    record?.role ?? '',
    record?.batting_hand ?? '',
    formatReportBowling(record),
    paymentStatusLabels[record?.payment_status] ?? '',
    formatReportDate(record?.registered_at),
  ];
}
