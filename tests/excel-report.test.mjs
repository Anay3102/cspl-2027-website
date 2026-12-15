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
const imageBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

test('creates a styled all-players workbook with one row per player and embedded images', () => {
  const files = unzipSync(buildPlayerWorkbook([record], {
    logoImage: imageBytes,
    playerImages: [imageBytes],
  }));
  const workbookXml = strFromU8(files['xl/workbook.xml']);
  const sheetXml = strFromU8(files['xl/worksheets/sheet1.xml']);
  const stylesXml = strFromU8(files['xl/styles.xml']);
  const drawingXml = strFromU8(files['xl/drawings/drawing1.xml']);

  assert.match(workbookXml, /name="Registered Players"/);
  assert.match(sheetXml, /CSPL 2027 – Cricket Sports Premier League/);
  assert.match(sheetXml, /Registered Players Report/);
  assert.match(sheetXml, /autoFilter ref="A5:J6"/);
  assert.match(sheetXml, /ySplit="5" topLeftCell="A6"/);
  assert.match(sheetXml, /r="A5"[^>]*>.*?Sr\. No\./);
  assert.match(sheetXml, /r="B5"[^>]*>.*?Photo/);
  assert.match(sheetXml, /r="C5"[^>]*>.*?Player Name/);
  assert.match(sheetXml, /r="D5"[^>]*>.*?Registration ID/);
  assert.match(sheetXml, /r="E5"[^>]*>.*?Mobile Number/);
  assert.match(sheetXml, /r="F5"[^>]*>.*?Playing Role/);
  assert.match(sheetXml, /r="G5"[^>]*>.*?Batting Style/);
  assert.match(sheetXml, /r="H5"[^>]*>.*?Bowling Style/);
  assert.match(sheetXml, /r="I5"[^>]*>.*?Payment Status/);
  assert.match(sheetXml, /r="J5"[^>]*>.*?Registration Date/);
  assert.match(sheetXml, /A &lt;Player&gt;/);
  assert.match(sheetXml, /CSPL27-000001/);
  assert.match(sheetXml, /Payment Verified/);
  assert.match(sheetXml, /Right Hand/);
  assert.doesNotMatch(sheetXml, /UPI Transaction ID|UTR|Photo URL/);
  assert.match(stylesXml, /FF17324F/);
  assert.match(drawingXml, /CSPL 2027 Logo/);
  assert.match(drawingXml, /PlayerPhoto1/);
  assert.deepEqual([...files['xl/media/image1.jpg']], [...imageBytes]);
  assert.deepEqual([...files['xl/media/image2.jpg']], [...imageBytes]);
});

test('rejects invalid workbook input instead of producing an empty success file', () => {
  assert.throws(() => buildPlayerWorkbook(null), /array/);
});

test('rejects an incomplete player-photo array', () => {
  assert.throws(() => buildPlayerWorkbook([record]), /photo entry/);
});
