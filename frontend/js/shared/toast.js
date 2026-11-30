import { $, escapeHtml } from "./dom.js";

const TOAST_DURATION_MS = 5000;

export function showToast(text, type = "info", durationMs = TOAST_DURATION_MS) {
  if (typeof document === "undefined" || !text) {
    return;
  }
  const container = $("#scms-toast-container");
  if (!container) {
    return;
  }

  const toast = document.createElement("div");
  const normalizedType = type === "success" || type === "error" ? type : "info";
  toast.className = `toast toast-${normalizedType}`;
  toast.setAttribute("role", "status");
  toast.innerHTML = `<span class="toast-text">${escapeHtml(text)}</span>
    <button type="button" class="toast-close" aria-label="Đóng thông báo">×</button>`;

  let timerId = null;
  const dismiss = () => {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
    toast.remove();
  };

  toast.querySelector(".toast-close")?.addEventListener("click", dismiss);
  container.appendChild(toast);

  if (durationMs > 0) {
    timerId = setTimeout(dismiss, durationMs);
  }
}
