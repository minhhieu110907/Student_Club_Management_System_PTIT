import { api } from "../core/api-client.js";
import { syncUserChrome } from "../core/auth.js";
import { state } from "../core/state.js";
import { translateApiError, translateRole } from "../locales/vi.js";
import { $, escapeHtml, message } from "./dom.js";
import { openDetailModal } from "./modal.js";
import { showToast } from "./toast.js";

export function toggleUserMenu(forceOpen) {
  const dropdown = $("#user-menu-dropdown");
  const trigger = $("#user-menu-trigger");
  if (!dropdown || !trigger) return;
  const shouldOpen =
    typeof forceOpen === "boolean" ? forceOpen : dropdown.classList.contains("hidden");
  dropdown.classList.toggle("hidden", !shouldOpen);
  trigger.setAttribute("aria-expanded", String(shouldOpen));
}

export function openProfileModal(onProfileUpdated) {
  toggleUserMenu(false);
  if (!state.user) return;
  const bodyHtml = `
    <form id="account-profile-form" class="stack">
      <label>
        Email
        <input type="email" value="${escapeHtml(state.user.email || "")}" disabled />
      </label>
      <label>
        Vai trò
        <input type="text" value="${escapeHtml(translateRole(state.user.global_role))}" disabled />
      </label>
      <label>
        Họ và tên
        <input
          id="profile-full-name-input"
          name="full_name"
          type="text"
          maxlength="160"
          required
          value="${escapeHtml(state.user.full_name || "")}"
        />
      </label>
      <p id="profile-modal-message" class="message" aria-live="polite"></p>
      <div class="actions">
        <button id="profile-submit-btn" type="submit" class="primary-action">Lưu thay đổi</button>
      </div>
    </form>
  `;
  if (!openDetailModal("Thông tin cá nhân", bodyHtml)) return;
  $("#profile-full-name-input")?.focus();

  $("#account-profile-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const generation = state.generation;
    const msgNode = $("#profile-modal-message");
    const submitBtn = $("#profile-submit-btn");
    const fullName = $("#profile-full-name-input")?.value?.trim() || "";
    if (!fullName) {
      message(msgNode, "Vui lòng nhập họ và tên.", "error");
      return;
    }
    if (submitBtn) submitBtn.disabled = true;
    try {
      const updated = await api("/api/v1/auth/me", {
        method: "PATCH",
        body: JSON.stringify({ full_name: fullName }),
      });
      if (state.generation !== generation) return;
      state.user = updated;
      syncUserChrome(state.workspace === "manager" ? "MANAGER" : null);
      $("#scms-detail-close")?.click();
      showToast("Đã cập nhật thông tin cá nhân.", "success");
      if (typeof onProfileUpdated === "function") {
        await onProfileUpdated(generation);
      }
    } catch (error) {
      if (state.generation !== generation) return;
      if (submitBtn) submitBtn.disabled = false;
      message(msgNode, translateApiError(error), "error");
    }
  });
}

export function openChangePasswordModal() {
  toggleUserMenu(false);
  if (!state.user) return;
  const bodyHtml = `
    <form id="account-password-form" class="stack">
      <label>
        Mật khẩu hiện tại
        <input
          id="cp-current-input"
          name="current_password"
          type="password"
          autocomplete="current-password"
          required
        />
      </label>
      <label>
        Mật khẩu mới (tối thiểu 10 ký tự)
        <input
          id="cp-new-input"
          name="new_password"
          type="password"
          minlength="10"
          autocomplete="new-password"
          required
        />
      </label>
      <label>
        Xác nhận mật khẩu mới
        <input
          id="cp-confirm-input"
          name="confirm_password"
          type="password"
          minlength="10"
          autocomplete="new-password"
          required
        />
      </label>
      <p id="cp-modal-message" class="message" aria-live="polite"></p>
      <div class="actions">
        <button id="cp-submit-btn" type="submit" class="primary-action">Đổi mật khẩu</button>
      </div>
    </form>
  `;
  if (!openDetailModal("Đổi mật khẩu", bodyHtml)) return;
  $("#cp-current-input")?.focus();

  $("#account-password-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const generation = state.generation;
    const msgNode = $("#cp-modal-message");
    const submitBtn = $("#cp-submit-btn");
    const currentPassword = $("#cp-current-input")?.value || "";
    const newPassword = $("#cp-new-input")?.value || "";
    const confirmPassword = $("#cp-confirm-input")?.value || "";

    if (newPassword.length < 10) {
      message(msgNode, "Mật khẩu mới phải có ít nhất 10 ký tự.", "error");
      return;
    }
    if (newPassword !== confirmPassword) {
      message(msgNode, "Xác nhận mật khẩu mới không khớp.", "error");
      return;
    }
    if (submitBtn) submitBtn.disabled = true;
    try {
      const result = await api("/api/v1/auth/change-password", {
        method: "POST",
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      if (state.generation !== generation) return;
      state.accessToken = result.access_token;
      $("#scms-detail-close")?.click();
      showToast("Đổi mật khẩu thành công.", "success");
    } catch (error) {
      if (state.generation !== generation) return;
      if (submitBtn) submitBtn.disabled = false;
      message(msgNode, translateApiError(error), "error");
    }
  });
}
