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
import { showToast } from "../shared/toast.js";

export function eventCard(event) {
  const isRegistered = Boolean(event.is_registered);
  const isFull = event.registration_count >= event.capacity;
  const actionButton = isRegistered
    ? `<button type="button" class="danger" data-event-cancel-reg="${event.id}" data-event-title="${escapeHtml(event.title)}">${escapeHtml(VI.student.eventCancelRegButton)}</button>`
    : `<button type="button" class="primary-action" data-event-register="${event.id}" ${isFull ? "disabled" : ""}>${escapeHtml(isFull ? VI.student.eventFullButton : VI.student.eventRegisterButton)}</button>`;
  return `<article class="card event-card-clickable" data-event-card="${event.id}" tabindex="0" aria-label="${escapeHtml(event.title)}">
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
  return `<article class="card event-card-clickable" data-event-card="${reg.event_id}" tabindex="0" aria-label="${escapeHtml(reg.event_title)}">
    <div class="card-heading">
      <h3>${escapeHtml(reg.event_title)}</h3>
      <span class="badge ${badgeClassForStatus(reg.status)}">${escapeHtml(translateStatus(reg.status))}</span>
    </div>
    <p class="meta">${escapeHtml(reg.club_name)} • ${escapeHtml(translateStatus(reg.event_status))}</p>
    <p>${escapeHtml(VI.student.eventDetailTime)} ${escapeHtml(formatDateTime(reg.event_starts_at))}</p>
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

  const [eventsPage, myRegsPage, activeRegsCountPage] = await Promise.all([
    api(`/api/v1/events?${eventParams.toString()}`),
    api(`/api/v1/event-registrations/mine?${regParams.toString()}`),
    eventsUiState.myRegsStatus === "REGISTERED"
      ? Promise.resolve(null)
      : api("/api/v1/event-registrations/mine?status=REGISTERED&page=1&page_size=1"),
  ]);
  if (state.generation !== generation) return;

  const activeRegsTotal =
    eventsUiState.myRegsStatus === "REGISTERED"
      ? myRegsPage.total || 0
      : activeRegsCountPage?.total || 0;
  setStatValue("#stat-student-regs", activeRegsTotal);

  const rawEvents = eventsPage.items || [];
  const searchQuery = (eventsUiState.eventsSearch || "").trim().toLowerCase();
  const filteredEvents = searchQuery
    ? rawEvents.filter(
        (item) =>
          (item.title || "").toLowerCase().includes(searchQuery) ||
          (item.location || "").toLowerCase().includes(searchQuery) ||
          (item.club_name || "").toLowerCase().includes(searchQuery),
      )
    : rawEvents;

  eventsNode.className = "cards discovery-grid";
  eventsNode.innerHTML =
    filteredEvents.length
      ? filteredEvents.map((item) => eventCard(item)).join("")
      : `<p class="empty">${escapeHtml(searchQuery ? "Không tìm thấy sự kiện phù hợp với từ khóa." : VI.student.noEvents)}</p>`;
  renderPagination(
    $("#events-pagination"),
    eventsPage.page || eventsUiState.eventsPage,
    eventsPage.page_size || pageSize,
    searchQuery ? filteredEvents.length : eventsPage.total || 0,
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
  const registerBtn = event.target.closest("button[data-event-register]");
  const cancelBtn = event.target.closest("button[data-event-cancel-reg]");
  const detailBtn = event.target.closest("button[data-event-detail]");
  const cardNode =
    !registerBtn && !cancelBtn && !event.target.closest("button, a, input, select, textarea")
      ? event.target.closest("[data-event-card]")
      : null;
  const detailEventId = detailBtn
    ? detailBtn.dataset.eventDetail
    : cardNode
      ? cardNode.dataset.eventCard
      : null;
  if (!detailEventId && !registerBtn && !cancelBtn) return;

  const generation = state.generation;
  const msgNode = $("#events-message");
  if (detailEventId) {
    const detailNode = $("#event-detail-panel");
    try {
      const item = await api(`/api/v1/events/${detailEventId}`);
      if (state.generation !== generation) return;
      const cancelDeadline = item.cancellation_deadline_at
        ? formatDateTime(item.cancellation_deadline_at)
        : VI.student.noCancelDeadline;
      const detailActionHtml =
        item.is_registered && item.status === "PUBLISHED"
          ? `<div class="actions">
              <button type="button" class="danger" data-modal-cancel-reg="${item.id}" data-event-title="${escapeHtml(item.title)}">${escapeHtml(VI.student.eventCancelRegButton)}</button>
            </div>`
          : "";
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
        ${detailActionHtml}
      `;
      if (!openDetailModal(item.title, detailHtml) && detailNode) {
        detailNode.classList.remove("hidden");
        detailNode.innerHTML = `<h3>${escapeHtml(item.title)}</h3>${detailHtml}`;
      } else {
        const modalCancelBtn = document.querySelector(
          `#scms-detail-body button[data-modal-cancel-reg="${item.id}"]`,
        );
        modalCancelBtn?.addEventListener("click", async () => {
          document.querySelector("#scms-detail-close")?.click();
          const confirmed = await openActionModal({
            title: VI.student.cancelRegConfirmTitle,
            body: VI.student.cancelRegConfirmBody(item.title),
            confirmLabel: VI.student.cancelRegConfirmAction,
            danger: true,
          });
          if (!confirmed || state.generation !== generation) return;
          try {
            await api(`/api/v1/events/${item.id}/registrations/me`, { method: "DELETE" });
            if (state.generation !== generation) return;
            showToast(VI.student.cancelledReg, "success");
            await onReload(generation);
          } catch (error) {
            if (state.generation !== generation) return;
            showToast(translateApiError(error), "error");
          }
        });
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
    const successMsg = registerBtn ? VI.student.registeredEvent : VI.student.cancelledReg;
    if (msgNode) message(msgNode, "");
    showToast(successMsg, "success");
    await onReload(generation);
  } catch (error) {
    if (state.generation !== generation) return;
    button.disabled = false;
    const errorMsg = translateApiError(error);
    if (msgNode) message(msgNode, "");
    showToast(errorMsg, "error");
  }
}
