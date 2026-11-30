import { state } from "./state.js";

const DEFAULT_TIMEOUT_MS = 20000;
let refreshPromise = null;
let refreshGeneration = null;

export function refreshAccessToken() {
  if (refreshPromise && refreshGeneration === state.generation) {
    return refreshPromise;
  }
  const generation = state.generation;
  const pending = (async () => {
    try {
      const response = await fetch("/api/v1/auth/refresh", {
        method: "POST",
        headers: { Origin: location.origin },
      });
      if (!response.ok) return false;
      const result = await response.json();
      if (state.generation !== generation) return false;
      state.accessToken = result.access_token;
      return true;
    } catch (_error) {
      return false;
    }
  })();
  refreshPromise = pending;
  refreshGeneration = generation;
  pending.finally(() => {
    if (refreshPromise === pending) {
      refreshPromise = null;
      refreshGeneration = null;
    }
  });
  return pending;
}

export async function api(path, options = {}, retry = true) {
  const generation = state.generation;
  const accessToken = state.accessToken;
  const headers = { Accept: "application/json", ...(options.headers || {}) };
  if (options.body) headers["Content-Type"] = "application/json";
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  let timeoutId = null;
  let internalController = null;
  const fetchOptions = { ...options, headers };

  if (!fetchOptions.signal && typeof AbortController !== "undefined") {
    internalController = new AbortController();
    fetchOptions.signal = internalController.signal;
    timeoutId = setTimeout(() => internalController.abort(), DEFAULT_TIMEOUT_MS);
    if (typeof timeoutId.unref === "function") timeoutId.unref();
  }

  let response;
  try {
    response = await fetch(path, fetchOptions);
  } catch (error) {
    if (internalController && error?.name === "AbortError") {
      const timeoutError = new Error("Yêu cầu quá thời gian chờ.");
      timeoutError.isTimeout = true;
      throw timeoutError;
    }
    throw error;
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }

  if (response.status === 401 && retry && state.generation === generation) {
    if (state.accessToken && state.accessToken !== accessToken) {
      return api(path, options, false);
    }
    if (await refreshAccessToken()) {
      return api(path, options, false);
    }
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => ({ message: `HTTP ${response.status}` }));
    const error = new Error(payload.message || `HTTP ${response.status}`);
    error.status = response.status;
    error.errorCode = payload.error_code;
    throw error;
  }

  return response.status === 204 ? null : response.json();
}
