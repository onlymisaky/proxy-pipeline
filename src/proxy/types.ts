import type { FastifyReplyFromOptions } from '@fastify/reply-from';
import type { FastifyBaseLogger, FastifyReply, FastifyRequest } from 'fastify';

import type { Readable } from 'node:stream';

export interface ProxyRequestState {
  method: string;
  path: string;
  queryString: string;
  headers: Record<string, string | string[]>;
  body?: unknown;
}

export type ProxyResponseMode = 'buffer' | 'stream';

export interface ProxyBaseResponseState {
  statusCode: number;
  headers: Record<string, string | string[]>;
  mode: ProxyResponseMode;
  isSse: boolean;
}

export type ProxyBufferedResponseState = ProxyBaseResponseState & {
  mode: 'buffer';
  body: Buffer;
  text: (encoding?: BufferEncoding) => string;
  json: <T = unknown>(encoding?: BufferEncoding) => T;
};

export type ProxyStreamingResponseState = ProxyBaseResponseState & {
  mode: 'stream';
  body?: undefined;
  text?: undefined;
  json?: undefined;
};

export type ProxyResponseState = ProxyBufferedResponseState | ProxyStreamingResponseState;

export interface ProxyMeta {
  traceId: string;
  startedAt: number;
}

export interface ProxyRequestContext {
  clientReq: FastifyRequest;
  clientRes: FastifyReply;
  upstream: URL;
  request: ProxyRequestState;
  meta: ProxyMeta;
}

export type ProxyResponseContext = ProxyRequestContext & {
  response: ProxyResponseState;
};

export type ProxyErrorContext = ProxyRequestContext & {
  error: Error;
};

export interface ProxyHooks {
  beforeRequest?: (context: ProxyRequestContext) => Promise<void> | void;
  transformResponse?: (context: ProxyResponseContext & { response: ProxyBufferedResponseState }) => Promise<void> | void;
  transformResponseStream?: (
    context: ProxyResponseContext,
    stream: Readable,
  ) => Promise<Readable> | Readable;
  onProxyError?: (context: ProxyErrorContext) => Promise<void> | void;
}

export interface CreateProxyServerOptions {
  upstream: string;
  timeout?: number;
  responseMode?: (context: ProxyRequestContext) => Promise<ProxyResponseMode> | ProxyResponseMode;
  hooks?: ProxyHooks;
  logger?: boolean | FastifyBaseLogger;
  replyFromOptions?: Omit<FastifyReplyFromOptions, 'base'>;
}
