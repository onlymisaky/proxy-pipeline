/* eslint-disable no-console */
import { resolveRuntimeConfig } from './config/resolve-runtime-config.js';
import { createProxyServer } from './proxy/create-proxy-server.js';
import {
  BLUE,
  colorize,
  CYAN,
  DIM,
  formatTimestamp,
  GREEN,
  indentBlock,
  MAGENTA,
  RESET,
  safeSerialize,
} from './utils/log.js';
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
      const timestamp = `${DIM}[${formatTimestamp()}]${RESET}`
      const method = colorize(context.request.method.toUpperCase(), BLUE)
      const path = colorize(context.request.path, BLUE)
      console.log(`${timestamp} ${method} ${path}`)
      if (context.request.queryString) {
        console.log(context.request.queryString)
      }

      const headers = colorize(indentBlock(safeSerialize(context.request.headers)), GREEN)
      console.log(headers)

      if (context.request.body) {
        const body = colorize(indentBlock(safeSerialize(context.request.body)), MAGENTA)
        console.log(body)
      }
    },
    transformResponse(context) {
      const text = context.response.text()
      const textBlock = indentBlock(safeSerialize(text))
      console.log(colorize(textBlock, CYAN))
    },
    transformResponseStream(context, stream) {
      stream.on('data', (data: Buffer) => {
        try {
          const responseEncoding = context.response.headers['content-encoding'];
          // TODO: Buffer encoding
          const text = !responseEncoding ? data.toString() : data.toString('utf-8');
          const serializedText = safeSerialize(text)
          const textBlock = indentBlock(serializedText)
          console.log(colorize(textBlock, CYAN))
        } catch {
          console.error(data.toString())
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
