import { Buffer } from 'node:buffer';
import type { Readable } from 'node:stream';
import { buffer as streamToBuffer } from 'node:stream/consumers';

import type { FastifyReply, FastifyRequest } from 'fastify';

import { normalizeOutgoingBody } from './body.js';
import {
  applyResponseHeaders,
  buildUpstreamHeaders,
  extractResponseHeaders,
  firstHeaderValue,
  normalizeHeaders,
} from './headers.js';
import { handleProxyError, toError } from './proxy-error.js';
import { buildRequestContext } from './request-context.js';
import type {
  CreateProxyServerOptions,
  ProxyBufferedResponseState,
  ProxyResponseContext,
  ProxyResponseMode,
  ProxyStreamingResponseState,
} from './types.js';
import { buildUpstreamUrl, normalizeMethod } from './upstream-url.js';

function isEventStreamContentType(value: string | string[] | undefined): boolean {
  const contentType = firstHeaderValue(value)?.split(';', 1)[0]?.trim().toLowerCase();
  return contentType === 'text/event-stream';
}

function clearContentLength(headers: Record<string, string | string[]>): void {
  delete headers['content-length'];
}

function normalizeBufferedContentType(
  headers: Record<string, string | string[]>,
  isSse: boolean,
): void {
  if (!isSse) {
    return;
  }

  if (isEventStreamContentType(headers['content-type'])) {
    headers['content-type'] = 'text/plain; charset=utf-8';
  }
}

function buildBufferedResponseState(
  statusCode: number,
  headers: Record<string, string | string[]>,
  body: Buffer,
  isSse: boolean,
): ProxyBufferedResponseState {
  return {
    statusCode,
    headers,
    mode: 'buffer',
    isSse,
    body,
    text: (encoding: BufferEncoding = 'utf8') => body.toString(encoding),
    json: <T = unknown>(encoding: BufferEncoding = 'utf8') => JSON.parse(body.toString(encoding)) as T,
  };
}

function buildStreamingResponseState(
  statusCode: number,
  headers: Record<string, string | string[]>,
  isSse: boolean,
): ProxyStreamingResponseState {
  return {
    statusCode,
    headers,
    mode: 'stream',
    isSse,
  };
}

export function createProxyHandler(options: CreateProxyServerOptions, upstream: URL) {
  return async function proxyHandler(request: FastifyRequest, reply: FastifyReply) {
    const context = buildRequestContext(request, reply, upstream);

    try {
      await options.hooks?.beforeRequest?.(context);
    } catch (error) {
      await handleProxyError(reply, context, toError(error), options);
      return reply;
    }

    const upstreamUrl = buildUpstreamUrl(upstream, context.request.path, context.request.queryString);
    const outboundHeaders = buildUpstreamHeaders(context.request.headers, upstream);
    const outgoingBody = normalizeOutgoingBody(context.request.body, outboundHeaders);
    const contentType = firstHeaderValue(outboundHeaders['content-type']);
    const method = normalizeMethod(context.request.method);

    return reply.from(upstreamUrl, {
      method,
      body: outgoingBody,
      contentType,
      rewriteRequestHeaders: () => outboundHeaders,
      timeout: options.timeout ?? 30_000,
      onError: async (proxyReply, error) => {
        await handleProxyError(proxyReply, context, error.error, options);
      },
      onResponse: async (_proxyRequest, proxyReply, upstreamResponse) => {
        try {
          const responseHeaders = normalizeHeaders(extractResponseHeaders(upstreamResponse));
          const isEventStreamResponse = isEventStreamContentType(responseHeaders['content-type']);
          const configuredMode: ProxyResponseMode = (await options.responseMode?.(context)) ?? 'stream';
          const responseMode: ProxyResponseMode = configuredMode;
          const statusCode = upstreamResponse.statusCode ?? 502;

          if (responseMode === 'buffer') {
            const body = await streamToBuffer(upstreamResponse.stream);
            const responseContext: ProxyResponseContext & { response: ProxyBufferedResponseState } = {
              ...context,
              response: buildBufferedResponseState(statusCode, responseHeaders, body, isEventStreamResponse),
            };

            await options.hooks?.transformResponse?.(responseContext);
            normalizeBufferedContentType(responseContext.response.headers, responseContext.response.isSse);

            proxyReply.code(responseContext.response.statusCode);
            applyResponseHeaders(proxyReply, responseContext.response.headers, responseContext.response.body);
            proxyReply.send(responseContext.response.body ?? Buffer.alloc(0));
            return;
          }

          const responseContext: ProxyResponseContext = {
            ...context,
            response: buildStreamingResponseState(statusCode, responseHeaders, isEventStreamResponse),
          };

          proxyReply.code(responseContext.response.statusCode);

          if (options.hooks?.transformResponseStream) {
            clearContentLength(responseContext.response.headers);
          }

          applyResponseHeaders(proxyReply, responseContext.response.headers);

          const responseStream: Readable = options.hooks?.transformResponseStream
            ? await options.hooks.transformResponseStream(responseContext, upstreamResponse.stream)
            : upstreamResponse.stream;

          proxyReply.send(responseStream);
        } catch (error) {
          await handleProxyError(proxyReply, context, toError(error), options);
        }
      },
    });
  };
}
