import type { FastifyInstance, FastifyServerOptions, HTTPMethods } from 'fastify';

import type { CreateProxyServerOptions } from './types.js';
import { randomUUID } from 'node:crypto';
import replyFrom from '@fastify/reply-from';
import fastify from 'fastify';

import rawBodyPlugin from 'fastify-raw-body';
import { createProxyHandler } from './proxy-handler.js';

const PROXY_METHODS: HTTPMethods[] = ['DELETE', 'GET', 'HEAD', 'OPTIONS', 'PATCH', 'POST', 'PUT'];

export function createProxyServer(options: CreateProxyServerOptions): FastifyInstance {
  const upstream = new URL(options.upstream);
  const loggerOptions: Pick<FastifyServerOptions, 'logger'> | Pick<FastifyServerOptions, 'loggerInstance'> = typeof options.logger === 'object'
    ? {
        loggerInstance: options.logger,
      }
    : {
        logger: !!options.logger,
      }
  const server = fastify({
    ...loggerOptions,
    disableRequestLogging: false,
    requestIdHeader: 'x-trace-id',
    genReqId: (request) => {
      const existing = request.headers['x-trace-id'];
      return typeof existing === 'string' && existing.length > 0 ? existing : randomUUID();
    },
  });

  server.register(replyFrom, {
    ...options.replyFromOptions,
    base: upstream.origin,
  });

  server.register(rawBodyPlugin, {
    field: 'rawBody',
    global: false,
    encoding: false,
    runFirst: true,
  });

  const handler = createProxyHandler(options, upstream);

  server.route({
    method: PROXY_METHODS,
    url: '/',
    config: {
      rawBody: true,
    },
    handler,
  });

  server.route({
    method: PROXY_METHODS,
    url: '/*',
    config: {
      rawBody: true,
    },
    handler,
  });

  return server;
}
