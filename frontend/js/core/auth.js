import { VI, translateApiError, translateRole } from "../locales/vi.js";
import { $, message, showView } from "../shared/dom.js";
import { openActionModal } from "../shared/modal.js";
import { api, refreshAccessToken } from "./api-client.js";
import { invalidateSessionState, replaceSessionState, state } from "./state.js";

let afterAiResetCallback = null;

export function setAfterAiReset(callback) {
  afterAiResetCallback = callback;
}

export function resetAiUiState() {
  if (typeof afterAiResetCallback === "function") {
    afterAiResetCallback();
  }
}

export function replaceSession(accessToken) {
  replaceSessionState(accessToken);
  resetAiUiState();
}

export function invalidateSession() {
  invalidateSessionState();
  resetAiUiState();
}

export function setPasswordVisibility(visible) {
  const input = $("#login-password");
  const toggle = $("#password-toggle");
  if (!input || !toggle) return;
  input.type = visible ? "text" : "password";
  toggle.setAttribute("aria-pressed", String(visible));
  toggle.setAttribute("aria-label", visible ? VI.auth.hidePassword : VI.auth.showPassword);
  $("[data-password-icon='eye']")?.classList.toggle("hidden", visible);
  $("[data-password-icon='eye-off']")?.classList.toggle("hidden", !visible);
  input.focus({ preventScroll: true });
}

export function toggleAuthMode(showRegister) {
  $("#login-form")?.classList.toggle("hidden", showRegister);
  $("#register-form")?.classList.toggle("hidden", !showRegister);
  const titleNode = $("#auth-heading");
  const leadNode = $("#auth-lead");
  if (titleNode) titleNode.textContent = showRegister ? VI.auth.registerTitle : VI.auth.loginTitle;
  if (leadNode) leadNode.textContent = showRegister ? VI.auth.registerLead : VI.auth.loginLead;
  message($("#login-message"), "");
}

export function showSignedOut(messageText = "") {
  invalidateSession();
  const summary = $("#session-summary");
  if (summary) summary.textContent = VI.app.signedOut;
  $("#mobile-menu-toggle")?.classList.add("hidden");
  showView("#login-view");
  toggleAuthMode(false);
  message($("#login-message"), messageText, messageText ? "success" : "");
}

export async function establishSession(onAuthenticated) {
  const generation = state.generation;
  try {
    if (!state.accessToken && !(await refreshAccessToken())) {
      throw new Error("No session");
    }
    const user = await api("/api/v1/auth/me");
    if (state.generation !== generation) return;
    state.user = user;
  } catch (_error) {
    if (state.generation === generation) showSignedOut();
    return;
  }

  const summary = $("#session-summary");
  if (summary) {
    summary.textContent = `${state.user.full_name} · ${translateRole(state.user.global_role)}`;
  }
  $("#mobile-menu-toggle")?.classList.remove("hidden");
  state.workspace = state.user.global_role === "ADMIN" ? "admin" : "student";
  state.activeSection = state.user.global_role === "ADMIN" ? "pending" : "overview";
  showView(state.user.global_role === "ADMIN" ? "#admin-view" : "#student-view");
  if (typeof onAuthenticated === "function") {
    await onAuthenticated(generation);
  }
}

export async function login(event, onAuthenticated) {
  event.preventDefault();
  const msgNode = $("#login-message");
  const formElement = event.currentTarget;
  const form = new FormData(formElement);
  const email = String(form.get("email") || "").trim();
  const password = String(form.get("password") || "");
  if (!email.includes("@")) {
    message(msgNode, VI.auth.emailInvalid, "error");
    return;
  }
  message(msgNode, VI.auth.signingIn);
  try {
    const result = await api(
      "/api/v1/auth/login",
      {
        method: "POST",
        headers: { Origin: location.origin },
        body: JSON.stringify({ email, password }),
      },
      false,
    );
    replaceSession(result.access_token);
    formElement.reset();
    await establishSession(onAuthenticated);
  } catch (error) {
    message(msgNode, translateApiError(error), "error");
  }
}

export async function registerStudent(event) {
  event.preventDefault();
  const msgNode = $("#login-message");
  const formElement = event.currentTarget;
  const form = new FormData(formElement);
  const fullName = String(form.get("full_name") || "").trim();
  const email = String(form.get("email") || "").trim();
  const password = String(form.get("password") || "");

  if (!fullName) {
    message(msgNode, VI.auth.fullNameRequired, "error");
    return;
  }
  if (!email.includes("@")) {
    message(msgNode, VI.auth.emailInvalid, "error");
    return;
  }
  if (password.length < 8) {
    message(msgNode, VI.auth.passwordMinLength, "error");
    return;
  }

  message(msgNode, VI.auth.registering);
  try {
    await api(
      "/api/v1/auth/register",
      {
        method: "POST",
        body: JSON.stringify({ email, full_name: fullName, password }),
      },
      false,
    );
    formElement.reset();
    toggleAuthMode(false);
    message(msgNode, VI.auth.registerSuccess, "success");
  } catch (error) {
    message(msgNode, translateApiError(error), "error");
  }
}

export async function logout() {
  const confirmed = await openActionModal({
    title: VI.auth.logoutConfirmTitle,
    body: VI.auth.logoutConfirmBody,
    confirmLabel: VI.auth.logoutConfirmAction,
  });
  if (!confirmed) return;

  const target =
    state.user?.global_role === "ADMIN"
      ? $("#admin-message")
      : state.workspace === "manager"
        ? $("#manager-events-message")
        : $("#student-message");
  message(target, VI.auth.signingOut);
  try {
    const response = await fetch("/api/v1/auth/logout", {
      method: "POST",
      headers: { Origin: location.origin },
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: `HTTP ${response.status}` }));
      throw new Error(error.message || `HTTP ${response.status}`);
    }
  } catch (error) {
    message(target, VI.auth.signOutFailed(error.message), "error");
    return;
  }
  message($("#student-message"), "");
  message($("#admin-message"), "");
  showSignedOut(VI.auth.signedOutSuccess);
}
