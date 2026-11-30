import { VI, formatNumber } from "../locales/vi.js";

export function $(selector) {
  return document.querySelector(selector);
}

export function showView(viewId) {
  ["#login-view", "#student-view", "#manager-view", "#admin-view"].forEach((id) => {
    const node = $(id);
    if (node) node.classList.add("hidden");
  });
  const target = $(viewId);
  if (target) target.classList.remove("hidden");
}

export function message(target, text, kind = "") {
  if (!target) return;
  target.textContent = text;
  target.className = `message ${kind}`.trim();
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function badgeClassForStatus(status) {
  const lower = String(status || "").toLowerCase();
  if (lower === "pending") return "pending";
  if (["approved", "active", "published", "completed", "done", "registered", "succeeded"].includes(lower)) {
    return "approved";
  }
  if (["rejected", "cancelled", "removed", "suspended", "failed"].includes(lower)) {
    return "rejected";
  }
  return "neutral";
}

export function renderPagination(node, page, pageSize, total, scope) {
  if (!node) return;
  const totalPages = Math.max(1, Math.ceil((total || 0) / pageSize));
  node.innerHTML = `
    <button type="button" class="secondary" data-page-scope="${scope}" data-page-dir="prev" ${page <= 1 ? "disabled" : ""}>${escapeHtml(VI.common.previous)}</button>
    <span class="meta">${escapeHtml(VI.common.pageSummary(page, totalPages, total || 0))}</span>
    <button type="button" class="secondary" data-page-scope="${scope}" data-page-dir="next" ${page >= totalPages ? "disabled" : ""}>${escapeHtml(VI.common.next)}</button>
  `;
}

export function toDatetimeLocalValue(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function setStatValue(selector, value) {
  const node = $(selector);
  if (node) node.textContent = formatNumber(value);
}
