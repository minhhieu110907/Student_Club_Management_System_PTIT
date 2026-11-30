import { api } from "../core/api-client.js";
import { eventsUiState, state } from "../core/state.js";
import {
  VI,
  formatDateTime,
  formatNumber,
  translateApiError,
  translateStatus,
} from "../locales/vi.js";
import {
  $,
  badgeClassForStatus,
  escapeHtml,
  message,
  renderPagination,
  setStatValue,
  toDatetimeLocalValue,
} from "../shared/dom.js";
import { openActionModal, openDetailModal } from "../shared/modal.js";
import { showToast } from "../shared/toast.js";
import { resolveActiveManagerClubId } from "./clubs.js";
import { loadManagerTaskBoard, setTaskFormMode } from "./tasks.js";

export function managerEventCard(event) {
  const editBtn =
    event.status === "DRAFT" || event.status === "PUBLISHED"
      ? `<button type="button" class="secondary" data-mgr-event-edit="${event.id}">${escapeHtml(VI.manager.editButton)}</button>`
      : "";
  const publishBtn =
    event.status === "DRAFT"
      ? `<button type="button" class="primary-action" data-mgr-event-publish="${event.id}" data-event-title="${escapeHtml(event.title)}">${escapeHtml(VI.manager.publishButton)}</button>`
      : "";
  const completeBtn =
    event.status === "PUBLISHED"
      ? `<button type="button" class="secondary" data-mgr-event-complete="${event.id}" data-event-title="${escapeHtml(event.title)}">Hoàn thành</button>`
      : "";
  const cancelBtn =
    event.status === "DRAFT" || event.status === "PUBLISHED"
      ? `<button type="button" class="danger" data-mgr-event-cancel="${event.id}" data-event-title="${escapeHtml(event.title)}">${escapeHtml(VI.manager.cancelEventButton)}</button>`
      : "";
  return `<article class="card">
    <div class="card-heading">
      <h3>${escapeHtml(event.title)}</h3>
      <span class="badge ${badgeClassForStatus(event.status)}">${escapeHtml(translateStatus(event.status))}</span>
    </div>
    <p class="meta">${escapeHtml(event.club_name)} • ${formatNumber(event.registration_count)}/${formatNumber(event.capacity)}</p>
    <p>${escapeHtml(event.location)} • ${escapeHtml(formatDateTime(event.starts_at))}</p>
    <div class="actions">
      ${editBtn}
      ${publishBtn}
      ${completeBtn}
      ${cancelBtn}
      <button type="button" class="secondary" data-mgr-event-participants="${event.id}" data-event-title="${escapeHtml(event.title)}">${escapeHtml(VI.manager.participantsButton)}</button>
      <button type="button" class="secondary" data-mgr-event-tasks="${event.id}">${escapeHtml(VI.manager.tasksButton)}</button>
    </div>
  </article>`;
}

export function setEventFormMode(eventItem) {
  const form = $("#event-create-form");
  const submitBtn = $("#event-submit-btn");
  const cancelEditBtn = $("#event-edit-cancel");
  eventsUiState.editingEvent = eventItem
    ? { id: eventItem.id, status: eventItem.status, club_id: eventItem.club_id }
    : null;
  if (!form) return;

  const setField = (name, value, disabled = false) => {
    const field = form.elements?.[name] || form.querySelector?.(`[name="${name}"]`);
    if (!field) return;
    if (value !== undefined) field.value = value;
    field.disabled = disabled;
  };

  if (!eventItem) {
    form.reset?.();
    setField("club_id", undefined, false);
    setField("visibility", "PUBLIC_STUDENTS", false);
    setField("starts_at", "", false);
    setField("ends_at", "", false);
    setField("registration_opens_at", "", false);
    if (submitBtn) submitBtn.textContent = VI.manager.createDraftBtn;
    cancelEditBtn?.classList.add("hidden");
    return;
  }

  const isPublished = eventItem.status === "PUBLISHED";
  setField("club_id", String(eventItem.club_id), true);
  setField("title", eventItem.title || "", false);
  setField("location", eventItem.location || "", false);
  setField("description", eventItem.description || "", false);
  setField("visibility", eventItem.visibility || "PUBLIC_STUDENTS", isPublished);
  setField("capacity", String(eventItem.capacity ?? 1), false);
  setField("starts_at", toDatetimeLocalValue(eventItem.starts_at), isPublished);
  setField("ends_at", toDatetimeLocalValue(eventItem.ends_at), isPublished);
  setField(
    "registration_opens_at",
    toDatetimeLocalValue(eventItem.registration_opens_at),
    isPublished,
  );
  setField(
    "registration_closes_at",
    toDatetimeLocalValue(eventItem.registration_closes_at),
    false,
  );
  setField(
    "cancellation_deadline_at",
    toDatetimeLocalValue(eventItem.cancellation_deadline_at),
    false,
  );
  if (submitBtn) submitBtn.textContent = VI.manager.saveEventBtn;
  cancelEditBtn?.classList.remove("hidden");
}

export async function loadManagerEvents(memberships, generation = state.generation) {
  const mgrList = $("#manager-events-list");
  if (!mgrList) return;

  const activeClubId = resolveActiveManagerClubId(memberships);
  if (activeClubId === null) {
    mgrList.innerHTML = "";
    eventsUiState.managedEventsById.clear();
    return;
  }

  const pageSize = 20;
  const params = new URLSearchParams({
    page: String(eventsUiState.mgrEventsPage),
    page_size: String(pageSize),
  });
  if (eventsUiState.mgrEventsStatus) {
    params.set("status", eventsUiState.mgrEventsStatus);
  }

  const clubEventsPage = await api(`/api/v1/clubs/${activeClubId}/events?${params.toString()}`);
  if (state.generation !== generation) return;

  const items = clubEventsPage.items || [];
  setStatValue("#stat-manager-events", clubEventsPage.total || 0);
  eventsUiState.managedEventsById.clear();
  items.forEach((item) => eventsUiState.managedEventsById.set(item.id, item));
  mgrList.className = "cards manager-events-grid";
  mgrList.innerHTML = items.length
    ? items.map((item) => managerEventCard(item)).join("")
    : `<p class="empty">${escapeHtml(VI.manager.noClubEvents)}</p>`;
  renderPagination(
    $("#manager-events-pagination"),
    clubEventsPage.page || eventsUiState.mgrEventsPage,
    clubEventsPage.page_size || pageSize,
    clubEventsPage.total || 0,
    "manager-events",
  );

  const taskEventSelect = $("#manager-tasks-event-select");
  if (taskEventSelect) {
    taskEventSelect.innerHTML = items.length
      ? items
          .map(
            (ev) =>
              `<option value="${ev.id}">${escapeHtml(ev.title)} (${escapeHtml(translateStatus(ev.status))})</option>`,
          )
          .join("")
      : `<option value="">Chưa có sự kiện</option>`;
  }

  if (!items.length) {
    eventsUiState.tasksEventId = null;
    eventsUiState.tasksClubId = activeClubId;
    const titleNode = $("#manager-tasks-event-title");
    const progressNode = $("#manager-task-progress");
    const assigneeSelect = $("#task-assignee-select");
    const tasksList = $("#manager-tasks-list");
    if (titleNode) titleNode.textContent = "Bảng công việc tổ chức";
    if (progressNode) {
      progressNode.textContent = "Câu lạc bộ chưa có sự kiện nào. Hãy tạo sự kiện trước khi giao công việc.";
    }
    if (assigneeSelect) {
      assigneeSelect.innerHTML = `<option value="">${escapeHtml(VI.manager.taskUnassigned)}</option>`;
    }
    if (tasksList) {
      tasksList.className = "cards";
      tasksList.innerHTML = `<p class="empty">${escapeHtml(VI.manager.noClubEvents)}</p>`;
    }
    return;
  }

  const shouldAutoSelect =
    eventsUiState.tasksClubId !== activeClubId ||
    !eventsUiState.tasksEventId ||
    !eventsUiState.managedEventsById.has(eventsUiState.tasksEventId);
  const targetEventId = shouldAutoSelect ? items[0].id : eventsUiState.tasksEventId;
  if (shouldAutoSelect) {
    eventsUiState.mgrTasksPage = 1;
    setTaskFormMode(null);
  }
  await loadManagerTaskBoard(targetEventId, activeClubId, generation);
}

export async function createClubEvent(event, onReload) {
  event.preventDefault();
  const generation = state.generation;
  const formElement = event.currentTarget;
  const form = new FormData(formElement);
  const clubId = form.get("club_id") || state.managerClubId;
  const msgNode = $("#manager-events-message");
  const editing = eventsUiState.editingEvent;

  const toIso = (raw) => new Date(String(raw)).toISOString();
  const rawCancel = String(form.get("cancellation_deadline_at") || "").trim();

  if (!editing || editing.status !== "PUBLISHED") {
    const startsAt = new Date(String(form.get("starts_at")));
    const endsAt = new Date(String(form.get("ends_at")));
    const opensAt = new Date(String(form.get("registration_opens_at")));
    const closesAt = new Date(String(form.get("registration_closes_at")));
    if (endsAt <= startsAt) {
      message(msgNode, VI.manager.eventTimeInvalid, "error");
      return;
    }
    if (closesAt <= opensAt) {
      message(msgNode, VI.manager.eventRegWindowInvalid, "error");
      return;
    }
  }

  if (msgNode) message(msgNode, editing ? VI.manager.savingEvent : VI.manager.creatingEvent);

  let payload;
  if (editing && editing.status === "PUBLISHED") {
    payload = {
      title: String(form.get("title") || ""),
      description: String(form.get("description") || ""),
      location: String(form.get("location") || ""),
      capacity: Number(form.get("capacity")),
      registration_closes_at: toIso(form.get("registration_closes_at")),
      cancellation_deadline_at: rawCancel ? toIso(rawCancel) : null,
    };
  } else {
    payload = {
      title: String(form.get("title") || ""),
      description: String(form.get("description") || ""),
      location: String(form.get("location") || ""),
      visibility: String(form.get("visibility") || "PUBLIC_STUDENTS"),
      capacity: Number(form.get("capacity")),
      starts_at: toIso(form.get("starts_at")),
      ends_at: toIso(form.get("ends_at")),
      registration_opens_at: toIso(form.get("registration_opens_at")),
      registration_closes_at: toIso(form.get("registration_closes_at")),
      cancellation_deadline_at: rawCancel ? toIso(rawCancel) : null,
    };
  }

  try {
    if (editing) {
      await api(`/api/v1/events/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
    } else {
      await api(`/api/v1/clubs/${clubId}/events`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
    }
    if (state.generation !== generation) return;
    setEventFormMode(null);
    const successMsg = editing ? VI.manager.eventUpdated : VI.manager.eventCreated;
    if (msgNode) message(msgNode, "");
    showToast(successMsg, "success");
    await onReload(generation);
  } catch (error) {
    if (state.generation !== generation) return;
    const errorMsg = translateApiError(error);
    if (msgNode) message(msgNode, errorMsg, "error");
    showToast(errorMsg, "error");
  }
}

export async function loadEventParticipants(eventId, generation = state.generation) {
  const panel = $("#manager-participants-panel");
  const listNode = $("#manager-participants-list");
  const pageNode = $("#manager-participants-pagination");
  const titleNode = $("#manager-participants-title");
  const msgNode = $("#manager-events-message");
  const pageSize = 20;
  try {
    const params = new URLSearchParams({
      page: String(eventsUiState.participantsPage),
      page_size: String(pageSize),
    });
    if (eventsUiState.participantsStatus) {
      params.set("status", eventsUiState.participantsStatus);
    }
    const data = await api(`/api/v1/events/${eventId}/registrations?${params.toString()}`);
    if (state.generation !== generation || !listNode) return;
    eventsUiState.participantsEventId = eventId;
    const eventItem = eventsUiState.managedEventsById.get(eventId);
    const modalTitle = eventItem
      ? VI.manager.participantsTitle(eventItem.title)
      : VI.manager.participantsButton;
    const tableHtml = data.items.length
      ? `<div class="table-scroll"><table class="data-table">
          <thead><tr>
            <th>${escapeHtml(VI.manager.participantColName)}</th>
            <th>${escapeHtml(VI.manager.participantColStatus)}</th>
            <th>${escapeHtml(VI.manager.participantColTime)}</th>
          </tr></thead>
          <tbody>${data.items
            .map(
              (p) => `<tr>
                <td>${escapeHtml(p.full_name)}</td>
                <td><span class="badge ${badgeClassForStatus(p.status)}">${escapeHtml(translateStatus(p.status))}</span></td>
                <td>${escapeHtml(formatDateTime(p.registered_at))}</td>
              </tr>`,
            )
            .join("")}</tbody>
        </table></div>`
      : `<p class="empty">${escapeHtml(VI.manager.noParticipants)}</p>`;

    const filterHtml = `
      <div class="filter-bar">
        <label>
          Trạng thái đăng ký
          <select id="modal-participants-filter-status">
            <option value="" ${eventsUiState.participantsStatus === "" ? "selected" : ""}>Tất cả</option>
            <option value="REGISTERED" ${eventsUiState.participantsStatus === "REGISTERED" ? "selected" : ""}>Đã đăng ký</option>
            <option value="CANCELLED" ${eventsUiState.participantsStatus === "CANCELLED" ? "selected" : ""}>Đã hủy</option>
          </select>
        </label>
      </div>
    `;
    const totalPages = Math.max(1, Math.ceil((data.total || 0) / (data.page_size || pageSize)));
    const curPage = data.page || eventsUiState.participantsPage;
    const paginationHtml = `
      <div class="pagination-bar">
        <button type="button" class="secondary" data-page-scope="participants" data-page-dir="prev" ${curPage <= 1 ? "disabled" : ""}>${escapeHtml(VI.common.previous)}</button>
        <span class="meta">${escapeHtml(VI.common.pageSummary(curPage, totalPages, data.total || 0))}</span>
        <button type="button" class="secondary" data-page-scope="participants" data-page-dir="next" ${curPage >= totalPages ? "disabled" : ""}>${escapeHtml(VI.common.next)}</button>
      </div>
    `;

    if (openDetailModal(modalTitle, `${filterHtml}${tableHtml}${paginationHtml}`)) {
      return;
    }

    panel?.classList.remove("hidden");
    if (titleNode && eventItem) titleNode.textContent = modalTitle;
    listNode.classList.remove("hidden");
    listNode.innerHTML = tableHtml;
    pageNode?.classList.remove("hidden");
    renderPagination(pageNode, curPage, data.page_size || pageSize, data.total || 0, "participants");
  } catch (error) {
    if (state.generation === generation && msgNode) {
      message(msgNode, translateApiError(error), "error");
    }
  }
}

export async function handleManagerEventAction(event, onReload, onNavigate) {
  const editBtn = event.target.closest("button[data-mgr-event-edit]");
  const publishBtn = event.target.closest("button[data-mgr-event-publish]");
  const completeBtn = event.target.closest("button[data-mgr-event-complete]");
  const cancelBtn = event.target.closest("button[data-mgr-event-cancel]");
  const participantsBtn = event.target.closest("button[data-mgr-event-participants]");
  const tasksBtn = event.target.closest("button[data-mgr-event-tasks]");
  if (!editBtn && !publishBtn && !completeBtn && !cancelBtn && !participantsBtn && !tasksBtn) return;

  const generation = state.generation;
  const msgNode = $("#manager-events-message");
  if (tasksBtn) {
    const eventId = Number(tasksBtn.dataset.mgrEventTasks);
    const eventItem = eventsUiState.managedEventsById.get(eventId);
    if (!Number.isInteger(eventId) || eventId <= 0 || !eventItem) {
      if (msgNode) message(msgNode, VI.manager.missingEventDetails, "error");
      return;
    }
    eventsUiState.mgrTasksPage = 1;
    setTaskFormMode(null);
    await loadManagerTaskBoard(eventId, eventItem.club_id, generation);
    if (typeof onNavigate === "function") onNavigate("tasks");
    return;
  }
  if (editBtn) {
    const eventItem = eventsUiState.managedEventsById.get(Number(editBtn.dataset.mgrEventEdit));
    if (eventItem) {
      setEventFormMode(eventItem);
      if (msgNode) {
        message(msgNode, VI.manager.editingEventStatus(eventItem.title, translateStatus(eventItem.status)));
      }
    }
    return;
  }
  if (participantsBtn) {
    eventsUiState.participantsPage = 1;
    await loadEventParticipants(Number(participantsBtn.dataset.mgrEventParticipants), generation);
    return;
  }

  const button = publishBtn || completeBtn || cancelBtn;
  const eventTitle = button.dataset.eventTitle || "";
  if (publishBtn) {
    const confirmed = await openActionModal({
      title: VI.manager.publishConfirmTitle,
      body: VI.manager.publishConfirmBody(eventTitle),
      confirmLabel: VI.manager.publishConfirmAction,
    });
    if (!confirmed) return;
  } else if (completeBtn) {
    const confirmed = await openActionModal({
      title: "Đánh dấu hoàn thành sự kiện",
      body: `Xác nhận sự kiện «${eventTitle}» đã kết thúc và chuyển sang trạng thái Đã hoàn thành?`,
      confirmLabel: "Hoàn thành",
    });
    if (!confirmed) return;
  } else {
    const reason = await openActionModal({
      title: VI.manager.cancelEventModalTitle,
      body: VI.manager.cancelEventModalBody(eventTitle),
      confirmLabel: VI.manager.cancelEventButton,
      danger: true,
      requireInput: true,
      inputLabel: VI.manager.cancelEventReasonLabel,
      inputPlaceholder: VI.manager.cancelEventReasonPlaceholder,
      inputRequiredMessage: VI.manager.rejectReasonRequired,
    });
    if (reason === null) return;
    button.dataset.cancelReason = reason;
  }

  button.disabled = true;
  try {
    if (publishBtn) {
      await api(`/api/v1/events/${publishBtn.dataset.mgrEventPublish}/publish`, {
        method: "POST",
      });
    } else if (completeBtn) {
      await api(`/api/v1/events/${completeBtn.dataset.mgrEventComplete}/complete`, {
        method: "POST",
      });
    } else {
      await api(`/api/v1/events/${cancelBtn.dataset.mgrEventCancel}/cancel`, {
        method: "POST",
        body: JSON.stringify({ cancellation_reason: button.dataset.cancelReason || "" }),
      });
    }
    if (state.generation !== generation) return;
    const successMsg = publishBtn
      ? VI.manager.eventPublished
      : completeBtn
        ? "Đã đánh dấu sự kiện hoàn thành."
        : VI.manager.eventCancelled;
    if (msgNode) message(msgNode, "");
    showToast(successMsg, "success");
    await onReload(generation);
  } catch (error) {
    if (state.generation !== generation) return;
    button.disabled = false;
    const errorMsg = translateApiError(error);
    if (msgNode) message(msgNode, errorMsg, "error");
    showToast(errorMsg, "error");
  }
}
