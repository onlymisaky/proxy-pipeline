export const RESET = '\x1B[0m'
export const DIM = '\x1B[2m'
export const BLUE = '\x1B[34m'
export const CYAN = '\x1B[36m'
export const GREEN = '\x1B[32m'
export const MAGENTA = '\x1B[35m'

export function formatTimestamp(date = new Date()) {
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  const seconds = String(date.getSeconds()).padStart(2, '0')
  return `${hours}:${minutes}:${seconds}`
}

export function safeSerialize(value: unknown) {
  if (typeof value === 'string') {
    return value
  }

  if (value === null) {
    return 'null'
  }

  if (value === undefined) {
    return 'undefined'
  }

  try {
    return JSON.stringify(value, null, 2)
  }
  catch {
    return JSON.stringify(
      {
        error: 'failed to serialize log payload',
      },
      null,
      2,
    )
  }
}

export function indentBlock(value: string) {
  return value
    .split('\n')
    .map(line => `  ${line}`)
    .join('\n')
}

export function writeLog(color: string, label: string, value: unknown) {
  const timestamp = `${DIM}[${formatTimestamp()}]${RESET}`
  const title = `${color}${label}${RESET}`
  const body = indentBlock(safeSerialize(value))
  // eslint-disable-next-line no-console
  console.log(`${timestamp} ${title}\n${body}`)
}

export function colorize(value: string, color: string) {
  return `${color}${value}${RESET}`
}
