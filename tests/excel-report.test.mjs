import test from 'node:test';
import assert from 'node:assert/strict';
import { strFromU8, unzipSync } from 'fflate';
import { buildPlayerWorkbook } from '../src/excel-report.js';

const record = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  registration_id: 'CSPL27-000001',
  name: 'A <Player>',
  age: 24,
  address: 'Chhatrapati Shivaji Chowk',
  whatsapp: '9876543210',
  role: 'Batter',
  batting_hand: 'Right Hand',
  bowling_type: 'Right Hand',
  bowling_arm: '',
  kit_size: 'M',
  payment_status: 'verified',
  registered_at: '2026-12-14T10:00:00.000Z',
  payment_confirmation_requested_at: '2026-12-14T10:30:00.000Z',
  approved_at: '2026-12-14T11:00:00.000Z',
  photo_url: 'https://project.supabase.co/storage/v1/object/authenticated/player-photos/test.jpg',
};

test('creates an XLSX workbook with player rows, filters and formatted headings', () => {
  const files = unzipSync(buildPlayerWorkbook([record]));
  const workbookXml = strFromU8(files['xl/workbook.xml']);
  const sheetXml = strFromU8(files['xl/worksheets/sheet1.xml']);
  const stylesXml = strFromU8(files['xl/styles.xml']);

  assert.match(workbookXml, /name="Registrations"/);
  assert.match(sheetXml, /autoFilter ref="A1:O2"/);
  assert.match(sheetXml, /Registration reference/);
  assert.match(sheetXml, /Player name/);
  assert.match(sheetXml, /A &lt;Player&gt;/);
  assert.match(sheetXml, /WhatsApp number/);
  assert.match(sheetXml, /Bowling/);
  assert.match(sheetXml, /Right Hand/);
  assert.doesNotMatch(sheetXml, /Batting style/);
  assert.match(sheetXml, /Payment Verified/);
  assert.doesNotMatch(sheetXml, /UPI Transaction ID|UTR/);
  assert.match(stylesXml, /FF7C2D12/);
});

test('rejects invalid workbook input instead of producing an empty success file', () => {
  assert.throws(() => buildPlayerWorkbook(null), /array/);
});
