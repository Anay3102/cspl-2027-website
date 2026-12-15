import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readBodyLimited } from '../supabase/functions/_shared/read-body.mjs';

test('reads a request body at the byte limit', async () => {
  const request = new Request('https://example.test', { method: 'POST', body: 'hello' });

  assert.equal(await readBodyLimited(request, 5), 'hello');
});

test('enforces the limit using UTF-8 byte length', async () => {
  const request = new Request('https://example.test', { method: 'POST', body: 'é' });

  assert.equal(await readBodyLimited(request, 2), 'é');

  const oversizedRequest = new Request('https://example.test', { method: 'POST', body: 'é' });
  assert.equal(await readBodyLimited(oversizedRequest, 1), null);
});

test('cancels a streamed request as soon as it exceeds the limit', async () => {
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('abc'));
      controller.enqueue(new TextEncoder().encode('def'));
    },
    cancel() {
      cancelled = true;
    },
  });
  const request = new Request('https://example.test', {
    method: 'POST',
    body: stream,
    duplex: 'half',
  });

  assert.equal(await readBodyLimited(request, 4), null);
  assert.equal(cancelled, true);
});
