const DEFAULT_PORT = 3000;
const DEFAULT_UPSTREAM = 'https://www.baidu.com/';

export interface RuntimeConfig {
  port: number;
  upstream: string;
}

interface ParsedArgs {
  port?: string;
  upstream?: string;
}

export function resolveRuntimeConfig(args: string[]): RuntimeConfig {
  const parsedArgs = parseCliArgs(args);

  const port = parsePort(parsedArgs.port ?? String(DEFAULT_PORT));
  const upstream = parseUpstream(parsedArgs.upstream ?? DEFAULT_UPSTREAM);

  return {
    port,
    upstream,
  };
}

function parseCliArgs(args: string[]): ParsedArgs {
  const parsedArgs: ParsedArgs = {};

  for (let index = 0; index < args.length; index += 1) {
    const current = args[index];

    if (current === '--port') {
      const value = args[index + 1];
      if (!value || value.startsWith('--')) {
        throw new Error('missing value for --port');
      }

      parsedArgs.port = value;
      index += 1;
      continue;
    }

    if (current === '--upstream') {
      const value = args[index + 1];
      if (!value || value.startsWith('--')) {
        throw new Error('missing value for --upstream');
      }

      parsedArgs.upstream = value;
      index += 1;
      continue;
    }

    if (current.startsWith('--')) {
      throw new Error(`unknown argument: ${current}`);
    }
  }

  return parsedArgs;
}

function parsePort(value: string): number {
  // eslint-disable-next-line e18e/prefer-static-regex
  if (!/^\d+$/.test(value)) {
    throw new Error(`invalid port: ${value}`);
  }

  const port = Number(value);
  if (!Number.isInteger(port) || port <= 0 || port > 65_535) {
    throw new Error(`invalid port: ${value}`);
  }

  return port;
}

function parseUpstream(value: string): string {
  if (value.trim().length === 0) {
    throw new Error('invalid upstream: value cannot be empty');
  }

  let upstream: URL;

  try {
    upstream = new URL(value);
  } catch {
    throw new Error(`invalid upstream URL: ${value}`);
  }

  if (upstream.protocol !== 'http:' && upstream.protocol !== 'https:') {
    throw new Error(`invalid upstream URL protocol: ${upstream.protocol}`);
  }

  return upstream.toString();
}
