import { api } from "../core/api-client.js";
import { eventsUiState, state } from "../core/state.js";
import {
  VI,
  formatDateTime,
  formatNumber,
  translateApiError,
  translateStatus,
  translateVisibility,
} from "../locales/vi.js";
import {
  $,
  badgeClassForStatus,
  escapeHtml,
  message,
  renderPagination,
  setStatValue,
} from "../shared/dom.js";
import { openActionModal, openDetailModal } from "../shared/modal.js";

export function eventCard(event) {
  const isRegistered = Boolean(event.is_registered);
  const isFull = event.registration_count >= event.capacity;
  const actionButton = isRegistered
    ? `<button type="button" class="secondary" data-event-cancel-reg="${event.id}" data-event-title="${escapeHtml(event.title)}">${escapeHtml(VI.student.eventCancelRegButton)}</button>`
    : `<button type="button" class="primary-action" data-event-register="${event.id}" ${isFull ? "disabled" : ""}>${escapeHtml(isFull ? VI.student.eventFullButton : VI.student.eventRegisterButton)}</button>`;
  return `<article class="card">
    <h3>${escapeHtml(event.title)}</h3>
    <p class="meta">${escapeHtml(event.club_name)} • ${escapeHtml(translateVisibility(event.visibility))} • ${formatNumber(event.registration_count)}/${formatNumber(event.capacity)}</p>
    <p>${escapeHtml(event.location)}</p>
    <p class="meta">${escapeHtml(formatDateTime(event.starts_at))}</p>
    <div class="actions">
      <button type="button" class="secondary" data-event-detail="${event.id}">${escapeHtml(VI.student.eventDetailButton)}</button>
      ${actionButton}
    </div>
  </article>`;
}

export function registrationCard(reg) {
  const canCancel = reg.status === "REGISTERED" && reg.event_status === "PUBLISHED";
  return `<article class="card">
    <div class="card-heading">
      <h3>${escapeHtml(reg.event_title)}</h3>
      <span class="badge ${badgeClassForStatus(reg.status)}">${escapeHtml(translateStatus(reg.status))}</span>
    </div>
    <p class="meta">${escapeHtml(reg.club_name)} • ${escapeHtml(translateStatus(reg.event_status))}</p>
    <p>${escapeHtml(VI.student.eventDetailTime)} ${escapeHtml(formatDateTime(reg.event_starts_at))}</p>
    ${canCancel ? `<div class="actions"><button type="button" class="danger" data-event-cancel-reg="${reg.event_id}" data-event-title="${escapeHtml(reg.event_title)}">${escapeHtml(VI.student.eventCancelRegButton)}</button></div>` : ""}
  </article>`;
}

export function syncEventClubFilterOptions(clubs) {
  const select = $("#events-filter-club");
  if (!select) return;
  const prev = select.value || eventsUiState.eventsClubId;
  const options = clubs
    .map((club) => `<option value="${club.id}">${escapeHtml(club.name)}</option>`)
    .join("");
  select.innerHTML = `<option value="">${escapeHtml(VI.student.filterClubAll)}</option>${options}`;
  if (prev && clubs.some((club) => String(club.id) === String(prev))) {
    select.value = String(prev);
  }
}

export async function loadStudentEventsAndRegistrations(generation = state.generation) {
  const eventsNode = $("#events-list");
  const myRegsNode = $("#my-registrations-list");
  if (!eventsNode || !myRegsNode) return;

  const pageSize = 20;
  const eventParams = new URLSearchParams({
    page: String(eventsUiState.eventsPage),
    page_size: String(pageSize),
  });
  if (eventsUiState.eventsVisibility) {
    eventParams.set("visibility", eventsUiState.eventsVisibility);
  }
  if (eventsUiState.eventsClubId) {
    eventParams.set("club_id", String(eventsUiState.eventsClubId));
  }
  if (eventsUiState.eventsUpcomingOnly) {
    eventParams.set("upcoming_only", "true");
  }

  const regParams = new URLSearchParams({
    page: String(eventsUiState.myRegsPage),
    page_size: String(pageSize),
  });
  if (eventsUiState.myRegsStatus) {
    regParams.set("status", eventsUiState.myRegsStatus);
  }

  const [eventsPage, myRegsPage] = await Promise.all([
    api(`/api/v1/events?${eventParams.toString()}`),
    api(`/api/v1/event-registrations/mine?${regParams.toString()}`),
  ]);
  if (state.generation !== generation) return;

  setStatValue("#stat-student-regs", myRegsPage.total || 0);

  eventsNode.className = "cards discovery-grid";
  eventsNode.innerHTML =
    eventsPage.items && eventsPage.items.length
      ? eventsPage.items.map((item) => eventCard(item)).join("")
      : `<p class="empty">${escapeHtml(VI.student.noEvents)}</p>`;
  renderPagination(
    $("#events-pagination"),
    eventsPage.page || eventsUiState.eventsPage,
    eventsPage.page_size || pageSize,
    eventsPage.total || 0,
    "events",
  );

  myRegsNode.className = "cards";
  myRegsNode.innerHTML =
    myRegsPage.items && myRegsPage.items.length
      ? myRegsPage.items.map((item) => registrationCard(item)).join("")
      : `<p class="empty">${escapeHtml(VI.student.noRegs)}</p>`;
  renderPagination(
    $("#my-registrations-pagination"),
    myRegsPage.page || eventsUiState.myRegsPage,
    myRegsPage.page_size || pageSize,
    myRegsPage.total || 0,
    "my-registrations",
  );
}

export async function handleEventAction(event, onReload) {
  const detailBtn = event.target.closest("button[data-event-detail]");
  const registerBtn = event.target.closest("button[data-event-register]");
  const cancelBtn = event.target.closest("button[data-event-cancel-reg]");
  if (!detailBtn && !registerBtn && !cancelBtn) return;

  const generation = state.generation;
  const msgNode = $("#events-message");
  if (detailBtn) {
    const detailNode = $("#event-detail-panel");
    try {
      const item = await api(`/api/v1/events/${detailBtn.dataset.eventDetail}`);
      if (state.generation !== generation) return;
      const cancelDeadline = item.cancellation_deadline_at
        ? formatDateTime(item.cancellation_deadline_at)
        : VI.student.noCancelDeadline;
      const detailHtml = `
        <div class="card-heading">
          <span class="meta">${escapeHtml(item.club_name)} • ${escapeHtml(translateVisibility(item.visibility))}</span>
          <span class="badge ${badgeClassForStatus(item.status)}">${escapeHtml(translateStatus(item.status))}</span>
        </div>
        <p>${escapeHtml(item.description)}</p>
        <p><strong>${escapeHtml(VI.student.eventDetailLocation)}</strong> ${escapeHtml(item.location)}</p>
        <p><strong>${escapeHtml(VI.student.eventDetailTime)}</strong> ${escapeHtml(formatDateTime(item.starts_at))} – ${escapeHtml(formatDateTime(item.ends_at))}</p>
        <p><strong>${escapeHtml(VI.student.eventDetailWindow)}</strong> ${escapeHtml(formatDateTime(item.registration_opens_at))} – ${escapeHtml(formatDateTime(item.registration_closes_at))}</p>
        <p><strong>${escapeHtml(VI.student.eventDetailCancelDeadline)}</strong> ${escapeHtml(cancelDeadline)}</p>
        <p><strong>${escapeHtml(VI.student.eventDetailSeats)}</strong> ${formatNumber(item.registration_count)}/${formatNumber(item.capacity)}</p>
      `;
      if (!openDetailModal(item.title, detailHtml) && detailNode) {
        detailNode.classList.remove("hidden");
        detailNode.innerHTML = `<h3>${escapeHtml(item.title)}</h3>${detailHtml}`;
      }
    } catch (error) {
      if (state.generation === generation && msgNode) {
        message(msgNode, translateApiError(error), "error");
      }
    }
    return;
  }

  if (cancelBtn) {
    const confirmed = await openActionModal({
      title: VI.student.cancelRegConfirmTitle,
      body: VI.student.cancelRegConfirmBody(cancelBtn.dataset.eventTitle || ""),
      confirmLabel: VI.student.cancelRegConfirmAction,
      danger: true,
    });
    if (!confirmed) return;
  }

  const button = registerBtn || cancelBtn;
  button.disabled = true;
  if (msgNode) message(msgNode, registerBtn ? VI.student.registeringEvent : VI.student.cancellingReg);
  try {
    if (registerBtn) {
      await api(`/api/v1/events/${registerBtn.dataset.eventRegister}/registrations`, {
        method: "POST",
      });
    } else {
      await api(`/api/v1/events/${cancelBtn.dataset.eventCancelReg}/registrations/me`, {
        method: "DELETE",
      });
    }
    if (state.generation !== generation) return;
    if (msgNode) {
      message(
        msgNode,
        registerBtn ? VI.student.registeredEvent : VI.student.cancelledReg,
        "success",
      );
    }
    await onReload(generation);
  } catch (error) {
    if (state.generation !== generation) return;
    button.disabled = false;
    if (msgNode) message(msgNode, translateApiError(error), "error");
  }
}
