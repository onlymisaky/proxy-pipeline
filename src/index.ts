import { createProxyServer } from './proxy/create-proxy-server.js';
import { resolveRuntimeConfig } from './config/resolve-runtime-config.js';

let runtimeConfig;

try {
  runtimeConfig = resolveRuntimeConfig(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

const { port, upstream } = runtimeConfig;

const server = createProxyServer({  
  upstream,
  responseMode() {
    return 'buffer';
  },
  hooks: {
    beforeRequest(context) {
      server.log.info(context, 'beforeRequest');
    },
    transformResponse(context) {
      server.log.info(context, 'transformResponse');
    },
  },
});

server
  .listen({ port, host: '0.0.0.0' })
  .then(() => {
    server.log.info({ port, upstream }, 'proxy server listening');
  })
  .catch((error) => {
    server.log.error(error, 'failed to start proxy server');
    process.exitCode = 1;
  });
