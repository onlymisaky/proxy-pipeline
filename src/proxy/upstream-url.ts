import type { FastifyRequest } from 'fastify';

export function buildUpstreamUrl(upstream: URL, path: string, queryString: string): string {
  const url = new URL(upstream.origin);
  url.pathname = path.startsWith('/') ? path : `/${path}`;
  url.search = queryString.length > 0 ? `?${queryString}` : '';
  return url.toString();
}

export function normalizeMethod(method: string): FastifyRequest['method'] {
  return method.toUpperCase() as FastifyRequest['method'];
}
