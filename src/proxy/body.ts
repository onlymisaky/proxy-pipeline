import { Buffer } from 'node:buffer';

import { firstHeaderValue } from './headers.js';

export function normalizeOutgoingBody(
  body: unknown,
  headers: Record<string, string | string[]>,
): string | Buffer | undefined {
  if (body === undefined || body === null) {
    delete headers['content-length'];
    return undefined;
  }

  if (Buffer.isBuffer(body)) {
    headers['content-length'] = String(body.byteLength);
    return body;
  }

  if (typeof body === 'string') {
    headers['content-length'] = String(Buffer.byteLength(body));
    return body;
  }

  const contentTypeHeader = firstHeaderValue(headers['content-type']);
  const contentType = contentTypeHeader?.split(';', 1)[0]?.trim();
  const serialized
    = contentType === 'application/x-www-form-urlencoded'
      ? new URLSearchParams(body as Record<string, string>).toString()
      : JSON.stringify(body);

  if (!contentTypeHeader) {
    headers['content-type'] = 'application/json; charset=utf-8';
  }

  headers['content-length'] = String(Buffer.byteLength(serialized));
  return serialized;
}
