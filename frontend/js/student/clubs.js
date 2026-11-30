import { api } from "../core/api-client.js";
import { state } from "../core/state.js";
import { VI, translateApiError, translateRole, translateStatus } from "../locales/vi.js";
import { $, badgeClassForStatus, escapeHtml, message, setStatValue } from "../shared/dom.js";
import { openActionModal } from "../shared/modal.js";
import { showToast } from "../shared/toast.js";

export function requestCard(request, admin = false) {
  const reason = request.rejection_reason
    ? `<p class="reason">${escapeHtml(request.rejection_reason)}</p>`
    : "";
  const actions = admin
    ? `<div class="actions"><button type="button" data-action="approve" data-id="${request.id}">${escapeHtml(VI.admin.approveButton)}</button><button type="button" class="danger" data-action="reject" data-id="${request.id}">${escapeHtml(VI.admin.rejectButton)}</button></div>`
    : "";
  return `<article class="card">
    <div class="card-heading">
      <h3>${escapeHtml(request.proposed_name)}</h3>
      <span class="badge ${badgeClassForStatus(request.status)}">${escapeHtml(translateStatus(request.status))}</span>
    </div>
    <p class="meta">${escapeHtml(request.category)}</p>
    <p>${escapeHtml(request.mission)}</p>
    <details><summary>${escapeHtml(VI.student.initialPlanSummary)}</summary><p>${escapeHtml(request.initial_plan)}</p></details>
    ${reason}
    ${actions}
  </article>`;
}

export function membershipApplicationCard(application, manager = false) {
  const reason = application.rejection_reason
    ? `<p class="reason">${escapeHtml(application.rejection_reason)}</p>`
    : "";
  const applicant = manager
    ? `<p><strong>${escapeHtml(application.applicant.full_name)}</strong></p>`
    : "";
  const motivation = application.motivation
    ? `<p>${escapeHtml(application.motivation)}</p>`
    : `<p class="meta">${escapeHtml(VI.student.noMotivation)}</p>`;
  const actions = manager
    ? `<div class="actions"><button type="button" data-membership-action="approve" data-id="${application.id}">${escapeHtml(VI.manager.approveButton)}</button><button type="button" class="danger" data-membership-action="reject" data-id="${application.id}">${escapeHtml(VI.manager.rejectButton)}</button></div>`
    : "";
  return `<article class="card">
    ${applicant}
    <div class="card-heading">
      <h3>${escapeHtml(application.club.name)}</h3>
      <span class="badge ${badgeClassForStatus(application.status)}">${escapeHtml(translateStatus(application.status))}</span>
    </div>
    ${motivation}
    ${reason}
    ${actions}
  </article>`;
}

export function renderDiscovery(clubs, applications, memberships) {
  const listNode = $("#discovery-list");
  if (!listNode) return;
  const query = state.clubSearchQuery.trim().toLowerCase();
  const filtered = query
    ? clubs.filter(
        (club) =>
          club.name.toLowerCase().includes(query) ||
          club.category.toLowerCase().includes(query) ||
          (club.description || "").toLowerCase().includes(query),
      )
    : clubs;

  const activeClubIds = new Set(
    memberships.filter((item) => item.status === "ACTIVE").map((item) => item.club.id),
  );
  const pendingClubIds = new Set(
    applications.filter((item) => item.status === "PENDING").map((item) => item.club.id),
  );
  const removedClubIds = new Set(
    memberships.filter((item) => item.status === "REMOVED").map((item) => item.club.id),
  );

  listNode.className = "cards discovery-grid";
  if (!clubs.length) {
    listNode.innerHTML = `<p class="empty">${escapeHtml(VI.student.noClubsAvailable)}</p>`;
    return;
  }
  if (!filtered.length) {
    listNode.innerHTML = `<p class="empty">${escapeHtml(VI.student.noClubsMatched)}</p>`;
    return;
  }

  listNode.innerHTML = filtered
    .map((club) => {
      let action;
      if (activeClubIds.has(club.id)) {
        action = `<p class="success"><strong>${escapeHtml(VI.student.activeMemberBadge)}</strong></p>`;
      } else if (pendingClubIds.has(club.id)) {
        action = `<p class="pending badge">${escapeHtml(VI.student.pendingAppBadge)}</p>`;
      } else if (removedClubIds.has(club.id)) {
        action = `<p class="reason">${escapeHtml(VI.student.removedNote)}</p>`;
      } else {
        action = `<form class="join-form" data-club-id="${club.id}">
          <label>${escapeHtml(VI.student.joinMotivationLabel)}
            <textarea name="motivation" maxlength="2000" placeholder="${escapeHtml(VI.student.joinMotivationPlaceholder)}"></textarea>
          </label>
          <button type="submit">${escapeHtml(VI.student.joinSubmitButton)}</button>
        </form>`;
      }
      return `<article class="card">
        <h3>${escapeHtml(club.name)}</h3>
        <p class="meta">${escapeHtml(club.category)}</p>
        <p>${escapeHtml(club.description)}</p>
        ${action}
      </article>`;
    })
    .join("");
}

export function renderMembershipApplications(applications) {
  const node = $("#membership-application-list");
  if (!node) return;
  node.className = "cards membership-grid";
  node.innerHTML = applications.length
    ? applications.map((item) => membershipApplicationCard(item)).join("")
    : `<p class="empty">${escapeHtml(VI.student.noMyApps)}</p>`;
}

export function renderMemberships(memberships) {
  const node = $("#membership-list");
  if (!node) return;
  node.className = "cards membership-grid";
  node.innerHTML = memberships.length
    ? memberships
        .map((membership) => {
          const leaveAction =
            membership.status === "ACTIVE" && membership.role === "MEMBER"
              ? `<div class="actions"><button type="button" class="danger" data-leave-membership="${membership.id}" data-club-name="${escapeHtml(membership.club.name)}">${escapeHtml(VI.student.leaveClubButton)}</button></div>`
              : "";
          return `<article class="card">
            <div class="card-heading">
              <h3>${escapeHtml(membership.club.name)}</h3>
              <span class="badge ${badgeClassForStatus(membership.status)}">${escapeHtml(translateStatus(membership.status))}</span>
            </div>
            <p class="meta">${escapeHtml(translateRole(membership.role))}</p>
            ${leaveAction}
          </article>`;
        })
        .join("")
    : `<p class="empty">${escapeHtml(VI.student.noMemberships)}</p>`;
}

export async function loadStudentClubsSection(generation = state.generation) {
  const [requests, clubs, activeClubs, applications, memberships] = await Promise.all([
    api("/api/v1/club-requests/mine"),
    api("/api/v1/clubs/mine"),
    api("/api/v1/clubs"),
    api("/api/v1/membership-applications/mine"),
    api("/api/v1/memberships/mine"),
  ]);

  if (state.generation !== generation) return null;

  state.memberships = memberships;
  state.clubsCatalog = activeClubs;

  setStatValue("#stat-student-clubs", clubs.length);
  setStatValue(
    "#stat-student-pending-apps",
    applications.filter((item) => item.status === "PENDING").length +
      requests.filter((item) => item.status === "PENDING").length,
  );

  const reqNode = $("#request-list");
  if (reqNode) {
    reqNode.className = "cards";
    reqNode.innerHTML = requests.length
      ? requests.map((item) => requestCard(item)).join("")
      : `<p class="empty">${escapeHtml(VI.student.noRequests)}</p>`;
  }

  const clubNode = $("#club-list");
  if (clubNode) {
    clubNode.className = "cards";
    clubNode.innerHTML = clubs.length
      ? clubs
          .map(
            (club) =>
              `<article class="card"><h3>${escapeHtml(club.name)}</h3><p class="meta">${escapeHtml(club.category)}</p><p>${escapeHtml(club.description)}</p></article>`,
          )
          .join("")
      : `<p class="empty">${escapeHtml(VI.student.noMyClubs)}</p>`;
  }

  renderDiscovery(activeClubs, applications, memberships);
  renderMembershipApplications(applications);
  renderMemberships(memberships);
  return { activeClubs, applications, memberships };
}

export async function submitClubRequest(event, onReload) {
  event.preventDefault();
  const generation = state.generation;
  const formElement = event.currentTarget;
  const form = new FormData(formElement);
  const msgNode = $("#student-message");
  message(msgNode, VI.student.submittingProposal);
  try {
    await api("/api/v1/club-requests", {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(form)),
    });
    if (state.generation !== generation) return;
    formElement.reset();
    message(msgNode, "");
    showToast(VI.student.proposalSubmitted, "success");
    await onReload(generation);
  } catch (error) {
    if (state.generation !== generation) return;
    const errorMsg = translateApiError(error);
    message(msgNode, "");
    showToast(errorMsg, "error");
  }
}

export async function submitMembershipApplication(event, onReload) {
  const formElement = event.target.closest("form[data-club-id]");
  if (!formElement) return;
  event.preventDefault();
  const generation = state.generation;
  const button = formElement.querySelector("button");
  const form = new FormData(formElement);
  const msgNode = $("#student-message");
  button.disabled = true;
  message(msgNode, VI.student.submittingJoin);
  try {
    const motivation = String(form.get("motivation") || "").trim();
    await api(`/api/v1/clubs/${formElement.dataset.clubId}/membership-applications`, {
      method: "POST",
      body: JSON.stringify({ motivation: motivation || null }),
    });
    if (state.generation !== generation) return;
    message(msgNode, "");
    showToast(VI.student.joinSubmitted, "success");
    await onReload(generation);
  } catch (error) {
    if (state.generation !== generation) return;
    button.disabled = false;
    const errorMsg = translateApiError(error);
    message(msgNode, "");
    showToast(errorMsg, "error");
  }
}

export async function leaveClub(event, onReload) {
  const button = event.target.closest("button[data-leave-membership]");
  if (!button) return;
  const clubName = button.dataset.clubName || "";
  const confirmed = await openActionModal({
    title: VI.student.leaveConfirmTitle,
    body: VI.student.leaveConfirmBody(clubName),
    confirmLabel: VI.student.leaveConfirmAction,
    danger: true,
  });
  if (!confirmed) return;

  const generation = state.generation;
  const msgNode = $("#student-message");
  button.disabled = true;
  message(msgNode, VI.student.leavingClub);
  try {
    await api(`/api/v1/memberships/${button.dataset.leaveMembership}/leave`, {
      method: "POST",
    });
    if (state.generation !== generation) return;
    message(msgNode, "");
    showToast(VI.student.leftClubSuccess, "success");
    await onReload(generation);
  } catch (error) {
    if (state.generation !== generation) return;
    button.disabled = false;
    const errorMsg = translateApiError(error);
    message(msgNode, "");
    showToast(errorMsg, "error");
  }
}
