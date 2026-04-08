import { createProxyServer } from './proxy/create-proxy-server.js';
import { resolveRuntimeConfig } from './config/resolve-runtime-config.js';
import { logRequestBefore, logResponseBefore } from './utils/log.js';
import { rewriteRequestHeaders } from './agentrouter/rewriting-request-headers.js';
import { fixMessage } from './agentrouter/fix-message.js';
import { createAppLogger } from './utils/logger.js';

let runtimeConfig;

try {
  runtimeConfig = resolveRuntimeConfig(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

const { port, upstream } = runtimeConfig;

const server = createProxyServer({
  logger: createAppLogger(),
  upstream,
  hooks: {
    beforeRequest(context) {
      logRequestBefore(context.request.body);
    },
    transformResponse(context) {
      logResponseBefore(context.response.text());
    },
    transformResponseStream(context, stream) {
      stream.on('data', (data: Buffer) => {
        try {
          const responseEncoding = context.response.headers['content-encoding'];
          // TODO: Buffer encoding
          const text = !responseEncoding ? data.toString() : data.toString('utf-8');
          logResponseBefore(text);
        } catch (error) {
          logResponseBefore(data.toString());
        }
      })
      return stream;
    },
  },
});

server
  .listen({ port, host: '0.0.0.0' })
  .catch((error) => {
    server.log.error(error, 'failed to start proxy server');
    process.exitCode = 1;
  });
