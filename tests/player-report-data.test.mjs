import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAYER_REPORT_COLUMNS,
  getPlayerReportValues,
} from '../src/player-report-data.js';

test('uses the approved registered-player column order', () => {
  assert.deepEqual(PLAYER_REPORT_COLUMNS, [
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
});

test('leaves unavailable fields blank and uses only actual payment statuses', () => {
  assert.deepEqual(getPlayerReportValues({
    name: 'Registered Player',
    role: 'Batter',
    batting_hand: 'Right Hand',
    payment_status: 'unrecognized',
  }, 0), [
    1,
    '',
    'Registered Player',
    '',
    '',
    'Batter',
    'Right Hand',
    '',
    '',
    '',
  ]);
});

test('formats known bowling and payment states without inventing a registration ID', () => {
  assert.deepEqual(getPlayerReportValues({
    registration_id: null,
    bowling_arm: 'Right Hand',
    bowling_type: 'Fast',
    payment_status: 'verification_pending',
  }, 2), [
    3,
    '',
    '',
    '',
    '',
    '',
    '',
    'Right Hand Fast',
    'Payment Verification Pending',
    '',
  ]);
});
