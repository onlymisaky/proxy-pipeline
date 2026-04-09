import type { FastifyReply } from 'fastify';

import type { CreateProxyServerOptions, ProxyErrorContext, ProxyRequestContext } from './types.js';

interface ReplyLike {
  code: (statusCode: number) => ReplyLike;
  header: (key: string, value: string | string[]) => ReplyLike;
  send: (payload?: unknown) => ReplyLike;
  sent: boolean;
  log: FastifyReply['log'];
}

export async function handleProxyError(
  reply: ReplyLike,
  context: ProxyRequestContext,
  error: Error,
  options: CreateProxyServerOptions,
): Promise<void> {
  const errorContext: ProxyErrorContext = {
    ...context,
    error,
  };

  try {
    await options.hooks?.onProxyError?.(errorContext);
  } catch (hookError) {
    reply.log.error({ err: hookError, traceId: context.meta.traceId }, 'proxy error hook failed');
  }

  reply.log.error(
    {
      err: error,
      traceId: context.meta.traceId,
      upstream: context.upstream.toString(),
      path: context.request.path,
    },
    'proxy request failed',
  );

  if (reply.sent) {
    return;
  }

  reply.code(502).send({
    error: 'Bad Gateway',
    message: error.message,
    traceId: context.meta.traceId,
  });
}

export function toError(error: unknown): Error {
  if (error instanceof Error) {
    return error;
  }

  return new Error(String(error));
}
