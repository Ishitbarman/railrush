/**
 * Single place to configure the backend base URL.
 * Set VITE_API_URL in frontend/.env.local to override, e.g. http://localhost:8080
 */
export const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8080').replace(/\/+$/, '');

export const apiUrl = (path) => `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
