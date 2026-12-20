import {createHandler} from './worker/handler.js';

// GitHub Pages is static. Run the existing allowlist projection in the browser,
// never proxy via ChatGPT Sites and never write to the scanner or GitHub.
// Only Accept is sent to the public GitHub endpoints to avoid CORS preflight.
export function createPagesReader(fetcher = (...args) => fetch(...args)) {
  const handler = createHandler({}, {fetcher: (url, options={}) => {
    const headers = new Headers();
    const accept = new Headers(options.headers).get('Accept');
    if (accept) headers.set('Accept', accept);
    return fetcher(url, {
      method: 'GET', headers, signal: options.signal, redirect: 'error',
      cache: 'no-store', credentials: 'omit', mode: 'cors', referrerPolicy: 'no-referrer',
    });
  }});
  return async function readPageData(path, options={}) {
    const parsed = new URL(path, 'https://alfa-pages.invalid/');
    if (parsed.origin !== 'https://alfa-pages.invalid' ||
        !['/public_state.json','/multi_scanner_state.json','/multi_scanner_events.json'].includes(parsed.pathname) ||
        (options.method && options.method !== 'GET')) {
      return new Response(null, {status: 405});
    }
    options.signal?.throwIfAborted();
    const response = await handler.fetch(new Request(parsed, {method: 'GET'}));
    options.signal?.throwIfAborted();
    return response;
  };
}
export const readPageData = createPagesReader();
