const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const nativeFetch = window.fetch.bind(window);

/**
 * Route same-origin API calls to the configured cloud API and log requests
 * without exposing authorization headers, request bodies, or credentials.
 */
window.fetch = async (input, init) => {
  const originalUrl = typeof input === 'string' ? input : input.url;
  const isApiRequest = originalUrl.startsWith('/api/');
  const requestUrl = isApiRequest ? `${API_BASE_URL}${originalUrl}` : originalUrl;
  const method = (init?.method || (typeof input !== 'string' ? input.method : 'GET')).toUpperCase();

  if (!isApiRequest) return nativeFetch(input, init);

  const startedAt = performance.now();
  console.info(`[Nexora API] ${method} ${requestUrl} started`);

  try {
    const response = await nativeFetch(requestUrl, init);
    const elapsedMs = Math.round(performance.now() - startedAt);
    const log = response.ok ? console.info : console.warn;
    log(`[Nexora API] ${method} ${requestUrl} completed with HTTP ${response.status} in ${elapsedMs}ms`);
    return response;
  } catch (error) {
    const elapsedMs = Math.round(performance.now() - startedAt);
    console.error(`[Nexora API] ${method} ${requestUrl} could not be reached after ${elapsedMs}ms`, error);
    throw error;
  }
};
