import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { strFromU8, unzipSync } from 'fflate';
import { Packer } from 'docx';
import { buildPlayerReportWordDocument } from '../src/player-report-word.js';

const logoBytes = new Uint8Array(await readFile(new URL('../assets/cspl-2027-logo.png', import.meta.url)));
const records = [
  {
    name: 'Report Test Player One',
    registration_id: 'CSPL27-000001',
    whatsapp: '9876543210',
    role: 'Batter',
    batting_hand: 'Right Hand',
    bowling_type: 'Nothing',
    payment_status: 'verified',
    registered_at: '2026-12-14T10:00:00.000Z',
  },
  {
    name: 'Report Test Player Two',
    registration_id: '',
    whatsapp: '9876543211',
    role: 'Bowler',
    batting_hand: 'Left Hand',
    bowling_type: 'Left Hand',
    payment_status: 'verification_pending',
    registered_at: null,
  },
];

test('creates a single landscape Word table with repeatable headings and player photos', async () => {
  const document = await buildPlayerReportWordDocument(records, logoBytes, [logoBytes, null]);
  const buffer = await Packer.toBuffer(document);
  const files = unzipSync(buffer);
  const documentXml = strFromU8(files['word/document.xml']);
  const tableRows = documentXml.match(/<w:tr>/g) ?? [];
  const embeddedImages = Object.keys(files).filter(path => path.startsWith('word/media/'));

  assert.match(documentXml, /CSPL 2027 – Cricket Sports Premier League/);
  assert.match(documentXml, /Registered Players Report/);
  assert.match(documentXml, /w:orient="landscape"/);
  assert.match(documentXml, /w:tblHeader/);
  assert.equal((documentXml.match(/<w:tbl>/g) ?? []).length, 1);
  assert.equal(tableRows.length, records.length + 1);
  assert.match(documentXml, /CSPL27-000001/);
  assert.match(documentXml, /Payment Verification Pending/);
  assert.ok(embeddedImages.length >= 1);
  assert.ok((documentXml.match(/<w:drawing>/g) ?? []).length >= 2);
  assert.doesNotMatch(documentXml, /Issued after payment verification/);
  assert.doesNotMatch(documentXml, /w:type="page"/);
});
