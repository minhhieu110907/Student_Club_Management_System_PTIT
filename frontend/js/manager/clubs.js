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
import { membershipApplicationCard } from "../student/clubs.js";

export function getManagedMemberships(memberships = state.memberships) {
  return memberships.filter((item) => item.status === "ACTIVE" && item.role === "MANAGER");
}

export function resolveActiveManagerClubId(memberships = state.memberships) {
  const managed = getManagedMemberships(memberships);
  if (!managed.length) {
    state.managerClubId = null;
    return null;
  }
  const stillManaged = managed.some((m) => m.club.id === state.managerClubId);
  if (!stillManaged) {
    state.managerClubId = managed[0].club.id;
  }
  return state.managerClubId;
}

export async function loadManagerClubsAndMembers(memberships, generation = state.generation) {
  const managed = getManagedMemberships(memberships);
  const activeClubId = resolveActiveManagerClubId(memberships);
  const switchers = [$("#manager-club-switcher"), $("#event-club-select")];

  switchers.forEach((select) => {
    if (!select) return;
    select.innerHTML = managed
      .map((m) => `<option value="${m.club.id}">${escapeHtml(m.club.name)}</option>`)
      .join("");
    if (activeClubId !== null) {
      select.value = String(activeClubId);
    }
  });

  if (!managed.length || activeClubId === null) {
    $("#manager-panel")?.classList.add("hidden");
    return;
  }

  const pageSize = 20;
  const [applications, membersPage] = await Promise.all([
    api(`/api/v1/clubs/${activeClubId}/membership-applications/pending`),
    api(`/api/v1/clubs/${activeClubId}/members?page=${eventsUiState.mgrMembersPage}&page_size=${pageSize}`),
  ]);
  if (state.generation !== generation) return;

  setStatValue("#stat-manager-apps", applications.length);
  setStatValue("#stat-manager-members", membersPage.total || 0);

  const activeClub = managed.find((m) => m.club.id === activeClubId)?.club;
  const clubTitleNode = $("#manager-club-heading");
  if (clubTitleNode && activeClub) {
    clubTitleNode.textContent = `${VI.manager.title} — ${activeClub.name}`;
  }

  const appsListNode = $("#manager-membership-list");
  if (appsListNode) {
    appsListNode.className = "cards";
    appsListNode.innerHTML = applications.length
      ? applications.map((item) => membershipApplicationCard(item, true)).join("")
      : `<p class="empty">${escapeHtml(VI.manager.noPendingApps)}</p>`;
  }

  const membersNode = $("#manager-members-list");
  if (membersNode) {
    const items = membersPage.items || [];
    membersNode.innerHTML = items.length
      ? `<div class="table-scroll"><table class="data-table">
          <thead><tr>
            <th>${escapeHtml(VI.manager.memberColName)}</th>
            <th>${escapeHtml(VI.manager.memberColRole)}</th>
            <th>${escapeHtml(VI.manager.memberColStatus)}</th>
            <th>${escapeHtml(VI.manager.memberColJoined)}</th>
          </tr></thead>
          <tbody>${items
            .map(
              (m) => `<tr>
                <td>${escapeHtml(m.full_name)}</td>
                <td>${escapeHtml(translateRole(m.role))}</td>
                <td><span class="badge ${badgeClassForStatus(m.status)}">${escapeHtml(translateStatus(m.status))}</span></td>
                <td>${escapeHtml(formatDateTime(m.joined_at))}</td>
              </tr>`,
            )
            .join("")}</tbody>
        </table></div>`
      : `<p class="empty">${escapeHtml(VI.manager.noMembers)}</p>`;
  }
  renderPagination(
    $("#manager-members-pagination"),
    membersPage.page || eventsUiState.mgrMembersPage,
    membersPage.page_size || pageSize,
    membersPage.total || 0,
    "manager-members",
  );
}

export async function reviewMembershipApplication(event, onReload) {
  const button = event.target.closest("button[data-membership-action]");
  if (!button) return;
  const generation = state.generation;
  const msgNode = $("#manager-message");
  button.disabled = true;
  message(msgNode, VI.manager.savingDecision);
  try {
    const options = { method: "POST" };
    if (button.dataset.membershipAction === "reject") {
      const reason = await openActionModal({
        title: VI.manager.rejectAppModalTitle,
        body: VI.manager.rejectAppModalBody,
        confirmLabel: VI.manager.rejectButton,
        danger: true,
        requireInput: true,
        inputLabel: VI.manager.rejectReasonLabel,
        inputPlaceholder: VI.manager.rejectReasonPlaceholder,
        inputRequiredMessage: VI.manager.rejectReasonRequired,
      });
      if (reason === null) {
        button.disabled = false;
        message(msgNode, "");
        return;
      }
      options.body = JSON.stringify({ rejection_reason: reason });
    }
    await api(
      `/api/v1/membership-applications/${button.dataset.id}/${button.dataset.membershipAction}`,
      options,
    );
    if (state.generation !== generation) return;
    message(msgNode, VI.manager.decisionSaved, "success");
    await onReload(generation);
  } catch (error) {
    if (state.generation !== generation) return;
    if (error.status !== 409) button.disabled = false;
    message(
      msgNode,
      error.status === 409 ? VI.manager.alreadyProcessed : translateApiError(error),
      error.status === 409 ? "" : "error",
    );
    if (error.status === 409) await onReload(generation);
  }
}
