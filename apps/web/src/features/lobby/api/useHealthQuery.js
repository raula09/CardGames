import { useQuery } from '@tanstack/react-query';

/** Fallback REST API base URL used when `VITE_API_URL` is not configured. */
const DEFAULT_API_URL = 'http://localhost:5000';

/**
 * @typedef {Object} HealthResponse
 * @property {string} status Service status, e.g. "healthy".
 * @property {string} service Service name, e.g. "CardArena.Api".
 * @property {string} timestampUtc ISO timestamp reported by the server.
 */

/**
 * Resolves the REST API base URL (no trailing slash).
 *
 * @returns {string} The API base URL, e.g. `http://localhost:5000`.
 */
export function getApiUrl() {
  return import.meta.env.VITE_API_URL || DEFAULT_API_URL;
}

/**
 * Fetches the backend health document from `GET /health`.
 *
 * @returns {Promise<HealthResponse>} Parsed health payload.
 * @throws {Error} When the response is not OK.
 */
export async function fetchHealth() {
  const response = await fetch(`${getApiUrl()}/health`);

  if (!response.ok) {
    throw new Error(`Health check failed with status ${response.status}`);
  }

  return response.json();
}

/**
 * TanStack Query hook for `GET /health`. REST/server state stays in Query, never in Zustand.
 *
 * @returns {import('@tanstack/react-query').UseQueryResult<HealthResponse, Error>} Query result.
 */
export function useHealthQuery() {
  return useQuery({
    queryKey: ['health'],
    queryFn: fetchHealth,
    retry: 1,
  });
}
