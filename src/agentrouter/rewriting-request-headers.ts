import { RooCodeHeaders } from './headers.js';

export function rewriteRequestHeaders(headers: Record<string, string>) {
  if (headers && Object.prototype.toString.call(headers) === '[object Object]') {
    Object.assign(headers, RooCodeHeaders);
  }
}
