import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlayerReportHtml } from '../src/player-report-pdf.js';
import { PLAYER_REPORT_COLUMNS } from '../src/player-report-data.js';

test('paginates the PDF as a continuous players table with repeated headings and totals', () => {
  const prepared = Array.from({ length: 9 }, (_, index) => ({
    record: {
      name: `Report Test Player ${index + 1}`,
      payment_status: 'awaiting_payment',
    },
    photoDataUrl: index === 0 ? 'data:image/jpeg;base64,dGVzdA==' : '',
  }));
  const html = buildPlayerReportHtml('data:image/jpeg;base64,bG9nbw==', prepared);
  const pages = [...html.matchAll(/<section class="report-page">([\s\S]*?)<\/section>/g)]
    .map(match => match[1]);
  const headers = [...html.matchAll(/<th scope="col">([^<]+)<\/th>/g)]
    .map(match => match[1]);

  assert.equal(pages.length, 2);
  assert.deepEqual(headers, [...PLAYER_REPORT_COLUMNS, ...PLAYER_REPORT_COLUMNS]);
  assert.equal((pages[0].match(/<tr>/g) ?? []).length, 9);
  assert.equal((pages[1].match(/<tr>/g) ?? []).length, 2);
  assert.match(pages[0], /Total players: 9/);
  assert.match(pages[0], /Page 1 of 2/);
  assert.match(pages[1], /Page 2 of 2/);
  assert.match(pages[0], /Report Test Player 1/);
  assert.match(pages[1], /Report Test Player 9/);
  assert.match(pages[0], /<img src="data:image\/jpeg;base64,dGVzdA==" alt="Player photo">/);
  assert.doesNotMatch(html, /Player Registration Profile/);
});
