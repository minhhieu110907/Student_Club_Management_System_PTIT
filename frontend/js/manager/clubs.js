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
  const memberParams = new URLSearchParams({
    page: String(eventsUiState.mgrMembersPage),
    page_size: String(pageSize),
  });
  if (eventsUiState.mgrMembersSearch) {
    memberParams.set("search", eventsUiState.mgrMembersSearch);
  }
  const [applications, membersPage] = await Promise.all([
    api(`/api/v1/clubs/${activeClubId}/membership-applications/pending`),
    api(`/api/v1/clubs/${activeClubId}/members?${memberParams.toString()}`),
  ]);
  if (state.generation !== generation) return;

  setStatValue("#stat-manager-apps", applications.length);
  setStatValue("#stat-manager-members", membersPage.total || 0);

  const activeClub = managed.find((m) => m.club.id === activeClubId)?.club;
  const clubTitleNode = $("#manager-club-heading");
  if (clubTitleNode && activeClub) {
    const activeTitle =
      (state.workspace === "manager" && VI.sectionMeta?.manager?.[state.activeSection]?.title) ||
      VI.manager.title;
    clubTitleNode.textContent = `${activeTitle} — ${activeClub.name}`;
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
            <th>Thao tác</th>
          </tr></thead>
          <tbody>${items
            .map((m) => {
              const isSelf = state.user && m.user_id === state.user.id;
              const nextRole = m.role === "MANAGER" ? "MEMBER" : "MANAGER";
              const roleBtnLabel = m.role === "MANAGER" ? "Chuyển Thành viên" : "Bổ nhiệm Quản lý";
              const removeBtn = isSelf
                ? ""
                : `<button type="button" class="danger" data-member-remove="${m.membership_id}" data-member-name="${escapeHtml(m.full_name)}">Gỡ khỏi CLB</button>`;
              return `<tr>
                <td>${escapeHtml(m.full_name)}</td>
                <td>${escapeHtml(translateRole(m.role))}</td>
                <td><span class="badge ${badgeClassForStatus(m.status)}">${escapeHtml(translateStatus(m.status))}</span></td>
                <td>${escapeHtml(formatDateTime(m.joined_at))}</td>
                <td>
                  <div class="actions">
                    <button type="button" class="secondary" data-member-role="${m.membership_id}" data-next-role="${nextRole}" data-member-name="${escapeHtml(m.full_name)}">${escapeHtml(roleBtnLabel)}</button>
                    ${removeBtn}
                  </div>
                </td>
              </tr>`;
            })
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
    message(msgNode, "");
    showToast(VI.manager.decisionSaved, "success");
    await onReload(generation);
  } catch (error) {
    if (state.generation !== generation) return;
    if (error.status !== 409) button.disabled = false;
    const errorMsg =
      error.status === 409 ? VI.manager.alreadyProcessed : translateApiError(error);
    message(msgNode, "");
    showToast(errorMsg, error.status === 409 ? "info" : "error");
    if (error.status === 409) await onReload(generation);
  }
}

export async function handleManagerMemberAction(event, onReload) {
  const roleBtn = event.target.closest("button[data-member-role]");
  const removeBtn = event.target.closest("button[data-member-remove]");
  const button = roleBtn || removeBtn;
  if (!button) return;

  const activeClubId = resolveActiveManagerClubId(state.memberships);
  if (activeClubId === null) return;
  const memberName = button.dataset.memberName || "thành viên";

  if (roleBtn) {
    const nextRole = roleBtn.dataset.nextRole || "MEMBER";
    const membershipId = roleBtn.dataset.memberRole;
    const confirmed = await openActionModal({
      title: "Thay đổi vai trò thành viên",
      body: `Chuyển vai trò của «${memberName}» thành ${translateRole(nextRole)}?`,
      confirmLabel: "Xác nhận",
    });
    if (!confirmed) return;
    const generation = state.generation;
    button.disabled = true;
    try {
      await api(`/api/v1/clubs/${activeClubId}/members/${membershipId}/role`, {
        method: "POST",
        body: JSON.stringify({ role: nextRole }),
      });
      if (state.generation !== generation) return;
      showToast(`Đã cập nhật vai trò của «${memberName}».`, "success");
      await onReload(generation);
    } catch (error) {
      if (state.generation !== generation) return;
      button.disabled = false;
      showToast(translateApiError(error), "error");
    }
    return;
  }

  const membershipId = removeBtn.dataset.memberRemove;
  const confirmed = await openActionModal({
    title: "Gỡ thành viên khỏi câu lạc bộ",
    body: `Gỡ «${memberName}» khỏi danh sách thành viên đang hoạt động?`,
    confirmLabel: "Gỡ khỏi CLB",
    danger: true,
  });
  if (!confirmed) return;

  const generation = state.generation;
  button.disabled = true;
  try {
    await api(`/api/v1/clubs/${activeClubId}/members/${membershipId}/remove`, {
      method: "POST",
    });
    if (state.generation !== generation) return;
    showToast(`Đã gỡ «${memberName}» khỏi câu lạc bộ.`, "success");
    await onReload(generation);
  } catch (error) {
    if (state.generation !== generation) return;
    button.disabled = false;
    showToast(translateApiError(error), "error");
  }
}
