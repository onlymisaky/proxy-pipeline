import type { FastifyReply, FastifyRequest } from 'fastify';

import type { ProxyRequestContext, ProxyRequestState } from './types.js';
import { normalizeHeaders } from './headers.js';

export function buildRequestContext(
  request: FastifyRequest,
  reply: FastifyReply,
  upstream: URL,
): ProxyRequestContext {
  return {
    clientReq: request,
    clientRes: reply,
    upstream,
    request: buildRequestState(request, upstream),
    meta: {
      traceId: request.id,
      startedAt: Date.now(),
    },
  };
}

export function buildRequestState(request: FastifyRequest, upstream: URL): ProxyRequestState {
  const incomingUrl = new URL(request.raw.url ?? '/', upstream);

  return {
    method: request.method,
    path: incomingUrl.pathname,
    queryString: incomingUrl.search.length > 1 ? incomingUrl.search.slice(1) : '',
    headers: normalizeHeaders(request.headers),
    body: requestBodyForHooks(request),
  };
}

export function requestBodyForHooks(request: FastifyRequest): unknown {
  if (request.body !== undefined) {
    return request.body;
  }

  return request.rawBody;
}
