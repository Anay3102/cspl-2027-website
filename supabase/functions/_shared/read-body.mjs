/**
 * Read a request body without buffering more than maxBytes.
 * @param {Request} request
 * @param {number} maxBytes
 * @returns {Promise<string | null>} Body text, or null when the limit is exceeded.
 */
export async function readBodyLimited(request, maxBytes) {
  const contentLength = request.headers.get('content-length');
  if (contentLength !== null) {
    const declaredBytes = Number(contentLength);
    if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) return null;
  }

  const reader = request.body?.getReader();
  if (!reader) return '';

  const decoder = new TextDecoder();
  const textChunks = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return null;
      }

      textChunks.push(decoder.decode(value, { stream: true }));
    }

    textChunks.push(decoder.decode());
    return textChunks.join('');
  } finally {
    reader.releaseLock();
  }
}
