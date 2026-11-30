import { api } from "../core/api-client.js";
import { eventsUiState, state } from "../core/state.js";
import {
  VI,
  formatDateTime,
  translateApiError,
  translateRole,
  translateStatus,
} from "../locales/vi.js";
import {
  $,
  badgeClassForStatus,
  escapeHtml,
  message,
  renderPagination,
  setStatValue,
} from "../shared/dom.js";
import { openActionModal } from "../shared/modal.js";
import { showToast } from "../shared/toast.js";
import { requestCard } from "../student/clubs.js";

const adminRequestsById = new Map();
const adminClubsById = new Map();

const AUDIT_ACTION_LABELS = {
  CLUB_SUSPENDED: "Tạm ngưng CLB",
  CLUB_REACTIVATED: "Kích hoạt lại CLB",
  CLUB_MEMBER_ROLE_UPDATED: "Đổi vai trò thành viên",
  CLUB_MEMBER_REMOVED: "Gỡ thành viên CLB",
  DEMO_UPDATE: "Cập nhật dữ liệu mẫu",
  DEMO_REVIEW: "Kiểm duyệt dữ liệu mẫu",
};

function adminClubCard(club) {
  const isActive = club.status === "ACTIVE";
  const actionBtn = isActive
    ? `<button type="button" class="danger" data-suspend-club="${club.id}">Tạm ngưng</button>`
    : `<button type="button" class="primary-action" data-reactivate-club="${club.id}">Kích hoạt lại</button>`;
  const createdText = club.created_at ? ` • Tạo ngày ${escapeHtml(formatDateTime(club.created_at))}` : "";
  return `<article class="card">
    <div class="card-heading">
      <h3>${escapeHtml(club.name)}</h3>
      <span class="badge ${badgeClassForStatus(club.status)}">${escapeHtml(translateStatus(club.status))}</span>
    </div>
    <p class="meta">${escapeHtml(club.category)}${createdText}</p>
    <p>${escapeHtml(club.description)}</p>
    <div class="actions">${actionBtn}</div>
  </article>`;
}

const AUDIT_RESOURCE_LABELS = {
  club: "Câu lạc bộ",
  club_membership: "Tư cách thành viên",
  club_creation_request: "Đề xuất lập CLB",
  membership_application: "Đơn gia nhập",
  event: "Sự kiện",
  event_task: "Công việc",
  user: "Tài khoản",
};

function formatAuditChanges(changes) {
  if (!changes || typeof changes !== "object") return "—";
  if (changes.from !== undefined && changes.to !== undefined) {
    const formatVal = (v) => (v === "MEMBER" || v === "MANAGER" ? translateRole(v) : translateStatus(v));
    return `${formatVal(changes.from)} → ${formatVal(changes.to)}`;
  }
  const parts = [];
  if (changes.user_id !== undefined) {
    parts.push(`Tài khoản #${changes.user_id}`);
  }
  if (changes.status !== undefined) {
    parts.push(`Trạng thái: ${translateStatus(changes.status)}`);
  }
  if (parts.length) return parts.join(" • ");
  return Object.entries(changes)
    .map(([k, v]) => `${k}: ${String(v)}`)
    .join(", ");
}

function adminAuditRow(entry) {
  const actionLabel = AUDIT_ACTION_LABELS[entry.action] || entry.action;
  const resourceLabel = AUDIT_RESOURCE_LABELS[entry.resource_type] || entry.resource_type;
  const actor = entry.actor_name ? entry.actor_name : `Hệ thống (#${entry.actor_user_id ?? "—"})`;
  const targetText = entry.club_name
    ? `${entry.club_name} (${resourceLabel} #${entry.resource_id})`
    : `${resourceLabel} #${entry.resource_id}`;
  const detailsText = formatAuditChanges(entry.safe_changes);
  const shortReqId = String(entry.request_id || "").slice(0, 8) || "—";
  return `<tr>
    <td><span class="meta">${escapeHtml(formatDateTime(entry.created_at))}</span></td>
    <td><strong>${escapeHtml(actionLabel)}</strong></td>
    <td>${escapeHtml(targetText)}</td>
    <td>${escapeHtml(actor)}</td>
    <td>${escapeHtml(detailsText)}</td>
    <td><code title="${escapeHtml(entry.request_id || "")}">${escapeHtml(shortReqId)}</code></td>
  </tr>`;
}

export async function loadAdminClubs(generation = state.generation) {
  const listNode = $("#admin-clubs-list");
  if (!listNode) return;
  const pageSize = 12;
  const params = new URLSearchParams({
    page: String(eventsUiState.adminClubsPage),
    page_size: String(pageSize),
  });
  if (eventsUiState.adminClubsStatus) {
    params.set("status", eventsUiState.adminClubsStatus);
  }
  if (eventsUiState.adminClubsSearch) {
    params.set("search", eventsUiState.adminClubsSearch);
  }
  const data = await api(`/api/v1/admin/clubs?${params.toString()}`).catch(() => null);
  if (!data || state.generation !== generation) return;
  const items = data.items || [];
  adminClubsById.clear();
  items.forEach((club) => adminClubsById.set(club.id, club));
  listNode.className = "cards";
  listNode.innerHTML = items.length
    ? items.map((club) => adminClubCard(club)).join("")
    : `<p class="empty">Không có câu lạc bộ phù hợp.</p>`;
  renderPagination(
    $("#admin-clubs-pagination"),
    data.page || eventsUiState.adminClubsPage,
    data.page_size || pageSize,
    data.total || 0,
    "admin-clubs",
  );
}

export async function loadAdminAuditLogs(generation = state.generation) {
  const listNode = $("#admin-audit-list");
  if (!listNode) return;
  const pageSize = 15;
  const params = new URLSearchParams({
    page: String(eventsUiState.adminAuditPage),
    page_size: String(pageSize),
  });
  if (eventsUiState.adminAuditAction) {
    params.set("action", eventsUiState.adminAuditAction);
  }
  const data = await api(`/api/v1/admin/audit-logs?${params.toString()}`).catch(() => null);
  if (!data || state.generation !== generation) return;
  const items = data.items || [];
  listNode.className = "";
  listNode.innerHTML = items.length
    ? `<div class="table-scroll"><table class="data-table">
        <thead><tr>
          <th>Thời gian</th>
          <th>Hành động</th>
          <th>Đối tượng</th>
          <th>Người thực hiện</th>
          <th>Chi tiết thay đổi</th>
          <th>Mã truy vết</th>
        </tr></thead>
        <tbody>${items.map((entry) => adminAuditRow(entry)).join("")}</tbody>
      </table></div>`
    : `<p class="empty">Chưa có bản ghi nhật ký nào.</p>`;
  renderPagination(
    $("#admin-audit-pagination"),
    data.page || eventsUiState.adminAuditPage,
    data.page_size || pageSize,
    data.total || 0,
    "admin-audit",
  );
}

export async function loadAdmin(generation = state.generation) {
  const requests = await api("/api/v1/admin/club-requests/pending");
  if (state.generation !== generation) return;

  adminRequestsById.clear();
  requests.forEach((item) => adminRequestsById.set(item.id, item));
  setStatValue("#stat-admin-pending", requests.length);

  const listNode = $("#admin-list");
  if (listNode) {
    listNode.className = "cards";
    listNode.innerHTML = requests.length
      ? requests.map((item) => requestCard(item, true)).join("")
      : `<p class="empty">${escapeHtml(VI.admin.noPending)}</p>`;
  }

  if ($("#stat-admin-active-clubs")) {
    const overview = await api("/api/v1/admin/overview").catch(() => null);
    if (overview && state.generation === generation) {
      setStatValue("#stat-admin-pending", overview.pending_club_requests ?? requests.length);
      setStatValue("#stat-admin-active-clubs", overview.active_clubs ?? 0);
      setStatValue("#stat-admin-suspended-clubs", overview.suspended_clubs ?? 0);
      setStatValue("#stat-admin-events", overview.upcoming_published_events ?? 0);
      setStatValue("#stat-admin-users", overview.total_users ?? 0);
    }
  }

  await Promise.all([loadAdminClubs(generation), loadAdminAuditLogs(generation)]);
}

export async function handleAdminClubAction(event) {
  const suspendBtn = event.target.closest("button[data-suspend-club]");
  const reactivateBtn = event.target.closest("button[data-reactivate-club]");
  const button = suspendBtn || reactivateBtn;
  if (!button) return;

  const isSuspend = Boolean(suspendBtn);
  const clubId = Number(isSuspend ? suspendBtn.dataset.suspendClub : reactivateBtn.dataset.reactivateClub);
  const club = adminClubsById.get(clubId);
  const clubName = club?.name || `#${clubId}`;

  const confirmed = await openActionModal({
    title: isSuspend ? "Tạm ngưng câu lạc bộ" : "Kích hoạt lại câu lạc bộ",
    body: isSuspend
      ? `Tạm ngưng hoạt động của «${clubName}»? Câu lạc bộ sẽ không thể tạo/công bố sự kiện hoặc nhận đơn mới.`
      : `Kích hoạt hoạt động trở lại cho «${clubName}»?`,
    confirmLabel: isSuspend ? "Tạm ngưng" : "Kích hoạt lại",
    danger: isSuspend,
  });
  if (!confirmed) return;

  const generation = state.generation;
  button.disabled = true;
  try {
    const action = isSuspend ? "suspend" : "reactivate";
    await api(`/api/v1/admin/clubs/${clubId}/${action}`, { method: "POST" });
    if (state.generation !== generation) return;
    showToast(
      isSuspend ? `Đã tạm ngưng «${clubName}».` : `Đã kích hoạt lại «${clubName}».`,
      "success",
    );
    await loadAdmin(generation);
  } catch (error) {
    if (state.generation !== generation) return;
    button.disabled = false;
    showToast(translateApiError(error), "error");
  }
}

export async function reviewClubRequest(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const generation = state.generation;
  const msgNode = $("#admin-message");
  const requestId = Number(button.dataset.id);
  const reqItem = adminRequestsById.get(requestId);
  const clubName = reqItem?.proposed_name || `#${requestId}`;

  if (button.dataset.action === "approve") {
    const confirmed = await openActionModal({
      title: VI.admin.approveConfirmTitle,
      body: VI.admin.approveConfirmBody(clubName),
      confirmLabel: VI.admin.approveConfirmAction,
    });
    if (!confirmed) return;
  } else {
    const reason = await openActionModal({
      title: VI.admin.rejectModalTitle,
      body: VI.admin.rejectModalBody,
      confirmLabel: VI.admin.rejectButton,
      danger: true,
      requireInput: true,
      inputLabel: VI.manager.rejectReasonLabel,
      inputPlaceholder: VI.manager.rejectReasonPlaceholder,
      inputRequiredMessage: VI.manager.rejectReasonRequired,
    });
    if (reason === null) return;
    button.dataset.rejectReason = reason;
  }

  button.disabled = true;
  message(msgNode, VI.admin.savingDecision);
  try {
    if (button.dataset.action === "approve") {
      await api(`/api/v1/admin/club-requests/${button.dataset.id}/approve`, { method: "POST" });
    } else {
      await api(`/api/v1/admin/club-requests/${button.dataset.id}/reject`, {
        method: "POST",
        body: JSON.stringify({ rejection_reason: button.dataset.rejectReason || "" }),
      });
    }
    if (state.generation !== generation) return;
    message(msgNode, "");
    showToast(VI.admin.decisionSaved, "success");
    await loadAdmin(generation);
  } catch (error) {
    if (state.generation !== generation) return;
    button.disabled = false;
    const errorMsg = translateApiError(error);
    message(msgNode, "");
    showToast(errorMsg, "error");
  }
}
