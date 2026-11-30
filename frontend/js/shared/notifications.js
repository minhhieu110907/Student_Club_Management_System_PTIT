import { api } from "../core/api-client.js";
import { state } from "../core/state.js";
import { formatDateTime, translateApiError } from "../locales/vi.js";
import { $, escapeHtml } from "./dom.js";
import { showToast } from "./toast.js";

const POLL_INTERVAL_MS = 3500;

const notifState = {
  items: [],
  unreadCount: 0,
  initialized: false,
  pollTimerId: null,
  pollGeneration: null,
  isPolling: false,
};

function triggerBellPulse() {
  const trigger = $("#notif-menu-trigger");
  if (!trigger) return;
  trigger.classList.remove("notif-bell-pulse");
  void trigger.offsetWidth;
  trigger.classList.add("notif-bell-pulse");
}

export function stopNotificationPolling() {
  if (notifState.pollTimerId !== null) {
    clearInterval(notifState.pollTimerId);
    notifState.pollTimerId = null;
  }
  notifState.pollGeneration = null;
  notifState.isPolling = false;
}

export function startNotificationPolling(generation = state.generation) {
  if (!state.user || typeof setInterval !== "function") return;
  if (notifState.pollTimerId !== null && notifState.pollGeneration === generation) {
    return;
  }
  stopNotificationPolling();
  notifState.pollGeneration = generation;
  notifState.pollTimerId = setInterval(() => {
    if (!state.user || state.generation !== generation) {
      stopNotificationPolling();
      return;
    }
    if (typeof document !== "undefined" && document.hidden) {
      return;
    }
    if (notifState.isPolling) {
      return;
    }
    notifState.isPolling = true;
    loadNotifications(generation, { quiet: true })
      .catch(() => {})
      .finally(() => {
        notifState.isPolling = false;
      });
  }, POLL_INTERVAL_MS);
}

export function toggleNotifMenu(forceOpen) {
  const dropdown = $("#notif-menu-dropdown");
  const trigger = $("#notif-menu-trigger");
  if (!dropdown || !trigger) return;
  const shouldOpen =
    typeof forceOpen === "boolean" ? forceOpen : dropdown.classList.contains("hidden");
  dropdown.classList.toggle("hidden", !shouldOpen);
  trigger.setAttribute("aria-expanded", String(shouldOpen));
}

export function renderNotifications() {
  const badge = $("#notif-unread-badge");
  const listNode = $("#notif-list");
  if (badge) {
    const count = notifState.unreadCount || 0;
    badge.textContent = count > 99 ? "99+" : String(count);
    badge.classList.toggle("hidden", count <= 0);
  }
  if (!listNode) return;
  if (!notifState.items.length) {
    listNode.innerHTML = `<p class="empty notif-empty">Chưa có thông báo nào.</p>`;
    return;
  }
  listNode.innerHTML = notifState.items
    .map((item) => {
      const unreadClass = item.read_at ? "" : "unread";
      return `<button
        type="button"
        class="notif-item ${unreadClass}"
        data-notif-id="${item.id}"
        data-notif-type="${escapeHtml(item.type)}"
        data-notif-read="${item.read_at ? "1" : "0"}"
      >
        <div class="notif-item-body">
          <p class="notif-item-text">${escapeHtml(item.safe_summary)}</p>
          <span class="meta">${escapeHtml(formatDateTime(item.created_at))}</span>
        </div>
        ${item.read_at ? "" : `<span class="notif-dot" aria-label="Chưa đọc"></span>`}
      </button>`;
    })
    .join("");
}

export function resetNotificationsUi() {
  stopNotificationPolling();
  notifState.items = [];
  notifState.unreadCount = 0;
  notifState.initialized = false;
  $("#notif-menu-wrap")?.classList.add("hidden");
  toggleNotifMenu(false);
  renderNotifications();
}

export async function loadNotifications(generation = state.generation, { quiet = false } = {}) {
  if (!state.user) return;
  $("#notif-menu-wrap")?.classList.remove("hidden");
  startNotificationPolling(generation);
  try {
    const data = await api("/api/v1/notifications?page=1&page_size=15");
    if (state.generation !== generation) return;
    const prevUnread = notifState.unreadCount;
    const nextItems = data.items || [];
    const nextUnread = Number(data.unread_count || 0);
    const shouldPulse = notifState.initialized && nextUnread > prevUnread;
    const prevSignature = notifState.items.map((i) => `${i.id}:${i.read_at || ""}`).join("|");
    const nextSignature = nextItems.map((i) => `${i.id}:${i.read_at || ""}`).join("|");
    const dropdown = $("#notif-menu-dropdown");
    const isDropdownOpen = Boolean(dropdown && !dropdown.classList.contains("hidden"));

    notifState.items = nextItems;
    notifState.unreadCount = nextUnread;
    notifState.initialized = true;

    if (quiet && isDropdownOpen) {
      const badge = $("#notif-unread-badge");
      if (badge) {
        badge.textContent = nextUnread > 99 ? "99+" : String(nextUnread);
        badge.classList.toggle("hidden", nextUnread <= 0);
      }
    } else if (!quiet || prevSignature !== nextSignature) {
      renderNotifications();
    }
    if (shouldPulse) {
      triggerBellPulse();
    }
  } catch {
    if (!quiet && state.generation === generation) {
      renderNotifications();
    }
  }
}

export async function markNotificationRead(notificationId, generation = state.generation) {
  const clickedItem = notifState.items.find((item) => item.id === notificationId) || null;
  if (!clickedItem || clickedItem.read_at) return;
  try {
    const updated = await api(`/api/v1/notifications/${notificationId}/read`, {
      method: "PATCH",
    });
    if (state.generation !== generation) return;
    notifState.items = notifState.items.map((item) =>
      item.id === notificationId ? { ...item, read_at: updated.read_at } : item,
    );
    notifState.unreadCount = Math.max(
      0,
      notifState.items.filter((item) => !item.read_at).length,
    );
    renderNotifications();
  } catch (error) {
    if (state.generation === generation) {
      showToast(translateApiError(error), "error");
    }
  }
}

export async function markAllNotificationsRead(generation = state.generation) {
  try {
    await api("/api/v1/notifications/read-all", { method: "PATCH" });
    if (state.generation !== generation) return;
    const nowIso = new Date().toISOString();
    notifState.items = notifState.items.map((item) => ({
      ...item,
      read_at: item.read_at || nowIso,
    }));
    notifState.unreadCount = 0;
    renderNotifications();
    showToast("Đã đánh dấu tất cả thông báo là đã đọc.", "success");
  } catch (error) {
    if (state.generation === generation) {
      showToast(translateApiError(error), "error");
    }
  }
}
