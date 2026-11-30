import { VI, translateApiError, translateRole } from "../locales/vi.js";
import { $, escapeHtml, message, showView } from "../shared/dom.js";
import { openActionModal } from "../shared/modal.js";
import { loadNotifications, resetNotificationsUi } from "../shared/notifications.js";
import { showToast } from "../shared/toast.js";
import { api, refreshAccessToken } from "./api-client.js";
import { invalidateSessionState, replaceSessionState, state } from "./state.js";

export function syncUserChrome(roleOverride = null) {
  const summary = $("#session-summary");
  const menuWrap = $("#user-menu-wrap");
  const dropdown = $("#user-menu-dropdown");
  const trigger = $("#user-menu-trigger");
  const footers =
    typeof document !== "undefined" && typeof document.querySelectorAll === "function"
      ? document.querySelectorAll("[data-sidebar-user]")
      : [];

  if (!state.user) {
    if (summary) {
      summary.textContent = VI.app.signedOut;
      summary.classList.remove("hidden");
    }
    const contextNode = $("#topbar-context");
    if (contextNode) {
      contextNode.textContent = "Câu lạc bộ và hoạt động sinh viên";
    }
    menuWrap?.classList.add("hidden");
    dropdown?.classList.add("hidden");
    trigger?.setAttribute("aria-expanded", "false");
    resetNotificationsUi();
    footers.forEach((node) => {
      node.innerHTML = "";
    });
    return;
  }

  const roleText = translateRole(roleOverride || state.user.global_role);
  const fullName = state.user.full_name || "Người dùng";
  const initial = (fullName.trim()[0] || "U").toUpperCase();

  if (summary) {
    summary.textContent = `${fullName} · ${roleText}`;
    summary.classList.add("hidden");
  }
  menuWrap?.classList.remove("hidden");
  const setText = (selector, value) => {
    const node = $(selector);
    if (node) node.textContent = value;
  };
  setText("#user-menu-avatar", initial);
  setText("#user-dropdown-avatar", initial);
  setText("#user-menu-name", fullName);
  setText("#user-dropdown-name", fullName);
  setText("#user-menu-role", roleText);
  setText("#user-dropdown-role", roleText);
  setText("#user-dropdown-email", state.user.email || "");

  footers.forEach((node) => {
    node.innerHTML = `<div class="sidebar-user-card">
      <div class="sidebar-user-info">
        <span class="user-avatar" aria-hidden="true">${escapeHtml(initial)}</span>
        <div class="sidebar-user-text">
          <strong>${escapeHtml(fullName)}</strong>
          <span>${escapeHtml(roleText)}</span>
        </div>
      </div>
      <button type="button" class="sidebar-quick-logout" data-quick-logout aria-label="Đăng xuất" title="Đăng xuất">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <polyline points="16 17 21 12 16 7" />
          <line x1="21" y1="12" x2="9" y2="12" />
        </svg>
      </button>
    </div>`;
  });
}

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
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem("scms_nav_state");
    }
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
}

function toggleFieldPasswordVisibility(inputSelector, toggleSelector, visible) {
  const input = $(inputSelector);
  const toggle = $(toggleSelector);
  if (!input || !toggle) return;
  input.type = visible ? "text" : "password";
  toggle.setAttribute("aria-pressed", String(visible));
  toggle.setAttribute("aria-label", visible ? VI.auth.hidePassword : VI.auth.showPassword);
  const eyeIcon = toggle.querySelector?.("[data-password-icon='eye']") || $("[data-password-icon='eye']");
  const eyeOffIcon =
    toggle.querySelector?.("[data-password-icon='eye-off']") || $("[data-password-icon='eye-off']");
  eyeIcon?.classList.toggle("hidden", visible);
  eyeOffIcon?.classList.toggle("hidden", !visible);
  input.focus({ preventScroll: true });
}

export function setPasswordVisibility(visible) {
  toggleFieldPasswordVisibility("#login-password", "#password-toggle", visible);
}

export function setRegisterPasswordVisibility(visible) {
  toggleFieldPasswordVisibility("#register-password", "#register-password-toggle", visible);
}

export function setRegisterPasswordConfirmVisibility(visible) {
  toggleFieldPasswordVisibility(
    "#register-password-confirm",
    "#register-password-confirm-toggle",
    visible,
  );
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
  syncUserChrome();
  $("#mobile-menu-toggle")?.classList.add("hidden");
  showView("#login-view");
  toggleAuthMode(false);
  message($("#login-message"), messageText, messageText ? "success" : "");
}

function readSavedNavForUser(user) {
  try {
    if (typeof sessionStorage === "undefined" || !user) return null;
    const raw = sessionStorage.getItem("scms_nav_state");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.userId !== user.id) return null;
    return parsed;
  } catch {
    return null;
  }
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

  const saved = readSavedNavForUser(state.user);
  const isAdmin = state.user.global_role === "ADMIN";
  const initialWorkspace = isAdmin
    ? "admin"
    : saved?.workspace === "manager"
      ? "manager"
      : "student";
  const defaultSection = isAdmin ? "pending" : "overview";
  const initialSection =
    saved && saved.workspace === initialWorkspace && saved.activeSection
      ? saved.activeSection
      : defaultSection;

  state.workspace = initialWorkspace;
  state.activeSection = initialSection;
  if (!isAdmin && saved?.managerClubId) {
    state.managerClubId = Number(saved.managerClubId) || null;
  }

  syncUserChrome(initialWorkspace === "manager" ? "MANAGER" : null);
  loadNotifications(generation).catch(() => {});
  $("#mobile-menu-toggle")?.classList.remove("hidden");

  const viewSelector =
    initialWorkspace === "admin"
      ? "#admin-view"
      : initialWorkspace === "manager"
        ? "#manager-view"
        : "#student-view";
  const viewRoot = $(viewSelector);
  if (viewRoot && typeof viewRoot.querySelectorAll === "function") {
    viewRoot.querySelectorAll("[data-section]").forEach((panel) => {
      const allowed = String(panel.dataset.section || "")
        .split(",")
        .map((s) => s.trim());
      panel.classList.toggle("hidden", !allowed.includes(initialSection));
    });
    viewRoot.querySelectorAll("[data-nav-section]").forEach((btn) => {
      const isActive = btn.dataset.navSection === initialSection;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-current", isActive ? "page" : "false");
    });
  }
  showView(viewSelector);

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
    message(msgNode, "");
    await establishSession(onAuthenticated);
    showToast("Đăng nhập thành công.", "success");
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
  const passwordConfirm = String(form.get("password_confirm") || "");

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
  if (password !== passwordConfirm) {
    message(msgNode, "Mật khẩu nhập lại không khớp.", "error");
    $("#register-password-confirm")?.focus({ preventScroll: true });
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
    message(msgNode, "");
    showToast(VI.auth.registerSuccess, "success");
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
    message(target, "");
    showToast(VI.auth.signOutFailed(error.message), "error");
    return;
  }
  message($("#student-message"), "");
  message($("#admin-message"), "");
  message($("#manager-events-message"), "");
  showSignedOut();
  showToast(VI.auth.signedOutSuccess, "success");
}
