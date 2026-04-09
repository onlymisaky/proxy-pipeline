import type { FastifyReply } from 'fastify';

import type { Buffer } from 'node:buffer';

interface ReplyLike {
  code: (statusCode: number) => ReplyLike;
  header: (key: string, value: string | string[]) => ReplyLike;
  send: (payload?: unknown) => ReplyLike;
  sent: boolean;
  log: FastifyReply['log'];
}

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

export function buildUpstreamHeaders(
  headers: Record<string, string | string[]>,
  upstream: URL,
): Record<string, string | string[]> {
  const nextHeaders = normalizeHeaders(headers);

  delete nextHeaders['content-length'];
  delete nextHeaders.host;

  nextHeaders.host = upstream.host;
  return nextHeaders;
}

export function normalizeHeaders(
  headers: Record<string, string | string[] | number | undefined>,
): Record<string, string | string[]> {
  const nextHeaders: Record<string, string | string[]> = {};

  for (const [headerName, headerValue] of Object.entries(headers)) {
    if (headerValue === undefined) {
      continue;
    }

    const normalizedName = headerName.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(normalizedName)) {
      continue;
    }

    if (Array.isArray(headerValue)) {
      nextHeaders[normalizedName] = headerValue.map(String);
      continue;
    }

    nextHeaders[normalizedName] = String(headerValue);
  }

  return nextHeaders;
}

export function applyResponseHeaders(
  reply: ReplyLike,
  headers: Record<string, string | string[]>,
  body?: Buffer,
): void {
  for (const [headerName, headerValue] of Object.entries(headers)) {
    if (headerName === 'content-length' && body) {
      continue;
    }

    reply.header(headerName, headerValue);
  }

  if (body) {
    reply.header('content-length', String(body.byteLength));
  }
}

export function firstHeaderValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
}

export function extractResponseHeaders(
  response: unknown,
): Record<string, string | string[] | number | undefined> {
  const headers = (response as { headers?: Record<string, string | string[] | number | undefined> }).headers;
  return headers ?? {};
}
