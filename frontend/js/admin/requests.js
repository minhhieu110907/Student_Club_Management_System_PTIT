import { api } from "../core/api-client.js";
import { state } from "../core/state.js";
import { VI, translateApiError } from "../locales/vi.js";
import { $, escapeHtml, message, setStatValue } from "../shared/dom.js";
import { openActionModal } from "../shared/modal.js";
import { requestCard } from "../student/clubs.js";

const adminRequestsById = new Map();

export async function loadAdmin(generation = state.generation) {
  const requests = await api("/api/v1/admin/club-requests/pending");
  if (state.generation !== generation) return;

  adminRequestsById.clear();
  requests.forEach((item) => adminRequestsById.set(item.id, item));
  setStatValue("#stat-admin-pending", requests.length);

  const listNode = $("#admin-list");
  if (!listNode) return;
  listNode.className = "cards";
  listNode.innerHTML = requests.length
    ? requests.map((item) => requestCard(item, true)).join("")
    : `<p class="empty">${escapeHtml(VI.admin.noPending)}</p>`;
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
    message(msgNode, VI.admin.decisionSaved, "success");
    await loadAdmin(generation);
  } catch (error) {
    if (state.generation !== generation) return;
    button.disabled = false;
    message(msgNode, translateApiError(error), "error");
  }
}
