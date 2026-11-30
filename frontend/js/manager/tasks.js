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
  toDatetimeLocalValue,
} from "../shared/dom.js";
import { showToast } from "../shared/toast.js";

export function managerTaskCard(task) {
  const assignee = task.assignee_name ? escapeHtml(task.assignee_name) : VI.manager.taskUnassigned;
  const dueText = task.due_at ? ` • ${VI.student.dueLabel} ${escapeHtml(formatDateTime(task.due_at))}` : "";
  let deadlineBadge = "";
  if (task.due_at && task.status !== "DONE" && task.status !== "CANCELLED") {
    const diffMs = new Date(task.due_at).getTime() - Date.now();
    if (Number.isFinite(diffMs)) {
      if (diffMs < 0) {
        deadlineBadge = `<span class="badge rejected">Quá hạn</span>`;
      } else if (diffMs <= 24 * 60 * 60 * 1000) {
        deadlineBadge = `<span class="badge pending">Sắp đến hạn</span>`;
      }
    }
  }
  return `<article class="card">
    <div class="card-heading">
      <h3>${escapeHtml(task.title)}</h3>
      <div class="actions">
        ${deadlineBadge}
        <span class="badge ${badgeClassForStatus(task.status)}">${escapeHtml(translateStatus(task.status))}</span>
      </div>
    </div>
    <p class="meta">${escapeHtml(VI.manager.taskAssigneeLabelShort)}: ${assignee}${dueText}</p>
    ${task.description ? `<p>${escapeHtml(task.description)}</p>` : ""}
    <div class="actions">
      <button type="button" class="secondary" data-mgr-task-edit="${task.id}">${escapeHtml(VI.manager.editReassignBtn)}</button>
      <button type="button" class="secondary" data-mgr-task-done="${task.id}" ${task.status === "DONE" ? "disabled" : ""}>${escapeHtml(VI.manager.markDoneBtn)}</button>
    </div>
  </article>`;
}

export function setTaskFormMode(taskItem) {
  const form = $("#task-create-form");
  const submitBtn = $("#task-submit-btn");
  const cancelBtn = $("#task-edit-cancel");
  eventsUiState.editingTaskId = taskItem ? taskItem.id : null;
  if (!form) return;

  const setField = (name, value) => {
    const field = form.elements?.[name] || form.querySelector?.(`[name="${name}"]`);
    if (field && value !== undefined) field.value = value;
  };
  if (!taskItem) {
    form.reset?.();
    setField("assignee_membership_id", "");
    if (submitBtn) submitBtn.textContent = VI.manager.createTaskBtn;
    cancelBtn?.classList.add("hidden");
    return;
  }
  setField("title", taskItem.title || "");
  setField("description", taskItem.description || "");
  setField("due_at", toDatetimeLocalValue(taskItem.due_at));
  setField(
    "assignee_membership_id",
    taskItem.assignee_membership_id ? String(taskItem.assignee_membership_id) : "",
  );
  if (submitBtn) submitBtn.textContent = VI.manager.saveTaskBtn;
  cancelBtn?.classList.remove("hidden");
}

export async function fetchAllClubMembers(clubId, generation = state.generation) {
  const pageSize = 100;
  const membersById = new Map();
  let page = 1;

  while (true) {
    const data = await api(`/api/v1/clubs/${clubId}/members?page=${page}&page_size=${pageSize}`);
    if (state.generation !== generation) return null;

    const items = Array.isArray(data.items) ? data.items : [];
    for (const member of items) {
      if (!membersById.has(member.membership_id)) {
        membersById.set(member.membership_id, member);
      }
    }

    const effectivePageSize = Number(data.page_size) || pageSize;
    const total = Number(data.total ?? items.length);
    if (items.length === 0 || items.length < effectivePageSize || page * effectivePageSize >= total) {
      break;
    }
    page += 1;
  }

  return Array.from(membersById.values());
}

export async function loadManagerTaskBoard(eventId, clubId, generation = state.generation) {
  const panel = $("#manager-tasks-panel");
  const listNode = $("#manager-tasks-list");
  const progressNode = $("#manager-task-progress");
  const assigneeSelect = $("#task-assignee-select");
  const msgNode = $("#manager-tasks-message");
  if (!panel || !listNode) return;
  if (!Number.isInteger(eventId) || eventId <= 0 || !Number.isInteger(clubId) || clubId <= 0) {
    if (msgNode) message(msgNode, VI.manager.missingEventDetails, "error");
    return;
  }

  const pageSize = 20;
  const taskParams = new URLSearchParams({
    page: String(eventsUiState.mgrTasksPage),
    page_size: String(pageSize),
  });
  if (eventsUiState.mgrTasksStatus) {
    taskParams.set("status", eventsUiState.mgrTasksStatus);
  }

  try {
    const [progress, tasksPage, allMembers] = await Promise.all([
      api(`/api/v1/events/${eventId}/task-progress`),
      api(`/api/v1/events/${eventId}/tasks?${taskParams.toString()}`),
      fetchAllClubMembers(clubId, generation),
    ]);
    if (state.generation !== generation || allMembers === null) return;

    eventsUiState.tasksEventId = eventId;
    eventsUiState.tasksClubId = clubId;
    const taskEventSelect = $("#manager-tasks-event-select");
    if (taskEventSelect) {
      taskEventSelect.value = String(eventId);
    }
    const eventItem = eventsUiState.managedEventsById.get(eventId);
    const titleNode = $("#manager-tasks-event-title");
    if (titleNode && eventItem) {
      titleNode.textContent = VI.manager.taskBoardNamedTitle(eventItem.title);
    }
    if (progressNode) {
      progressNode.textContent = VI.manager.taskProgressSummary(progress);
    }
    if (assigneeSelect) {
      const currentVal = assigneeSelect.value;
      const memberOptions = allMembers
        .map(
          (m) =>
            `<option value="${m.membership_id}">${escapeHtml(m.full_name)} (${escapeHtml(translateRole(m.role))})</option>`,
        )
        .join("");
      assigneeSelect.innerHTML = `<option value="">${escapeHtml(VI.manager.taskUnassigned)}</option>${memberOptions}`;
      if (currentVal) assigneeSelect.value = currentVal;
    }
    const filterAssigneeSelect = $("#manager-tasks-filter-assignee");
    if (filterAssigneeSelect) {
      const memberFilterOptions = allMembers
        .map(
          (m) =>
            `<option value="${m.membership_id}">${escapeHtml(m.full_name)}</option>`,
        )
        .join("");
      filterAssigneeSelect.innerHTML = `<option value="">Tất cả thành viên</option><option value="unassigned">${escapeHtml(VI.manager.taskUnassigned)}</option>${memberFilterOptions}`;
      filterAssigneeSelect.value = eventsUiState.mgrTasksAssignee || "";
    }
    const rawItems = tasksPage.items || [];
    eventsUiState.managedTasksById.clear();
    rawItems.forEach((t) => eventsUiState.managedTasksById.set(t.id, t));
    const assigneeFilter = eventsUiState.mgrTasksAssignee;
    const items = rawItems.filter((t) => {
      if (!assigneeFilter) return true;
      if (assigneeFilter === "unassigned") return !t.assignee_membership_id;
      return String(t.assignee_membership_id || "") === String(assigneeFilter);
    });
    if (!items.length) {
      listNode.className = "cards";
      listNode.innerHTML = `<p class="empty">${escapeHtml(assigneeFilter ? "Không có công việc phù hợp với bộ lọc." : VI.manager.noEventTasks)}</p>`;
    } else {
      const columns = ["TODO", "IN_PROGRESS", "DONE"].map((statusKey) => {
        const colItems = items.filter((t) => t.status === statusKey);
        const body = colItems.length
          ? colItems.map((t) => managerTaskCard(t)).join("")
          : `<p class="empty">—</p>`;
        return `<div class="kanban-column">
          <h3 class="kanban-column-title">${escapeHtml(translateStatus(statusKey))} (${colItems.length})</h3>
          ${body}
        </div>`;
      });
      listNode.className = "kanban-grid";
      listNode.innerHTML = columns.join("");
    }
    renderPagination(
      $("#manager-tasks-pagination"),
      tasksPage.page || eventsUiState.mgrTasksPage,
      tasksPage.page_size || pageSize,
      assigneeFilter ? items.length : tasksPage.total || 0,
      "manager-tasks",
    );
  } catch (error) {
    if (state.generation === generation && msgNode) {
      message(msgNode, translateApiError(error), "error");
    }
  }
}

export async function submitManagerTask(event, onAfterUpdate) {
  event.preventDefault();
  const msgNode = $("#manager-tasks-message");
  const selectEventId = Number($("#manager-tasks-event-select")?.value || 0);
  const targetEventId = eventsUiState.tasksEventId || (selectEventId > 0 ? selectEventId : null);
  if (!targetEventId) {
    const missingMsg = "Vui lòng chọn một sự kiện trước khi giao công việc.";
    if (msgNode) message(msgNode, "");
    showToast(missingMsg, "error");
    return;
  }
  eventsUiState.tasksEventId = targetEventId;
  const generation = state.generation;
  const formElement = event.currentTarget;
  const submitBtn = $("#task-submit-btn");
  const form = new FormData(formElement);
  const rawAssignee = String(form.get("assignee_membership_id") || "").trim();
  const rawDesc = String(form.get("description") || "").trim();
  const rawDue = String(form.get("due_at") || "").trim();
  const payload = {
    title: String(form.get("title") || ""),
    description: rawDesc || null,
    due_at: rawDue ? new Date(rawDue).toISOString() : null,
    assignee_membership_id: rawAssignee ? Number(rawAssignee) : null,
  };
  const editingId = eventsUiState.editingTaskId;
  if (submitBtn) submitBtn.disabled = true;
  if (msgNode) message(msgNode, editingId ? VI.manager.savingTask : VI.manager.creatingTask);
  try {
    if (editingId) {
      await api(`/api/v1/event-tasks/${editingId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
    } else {
      await api(`/api/v1/events/${targetEventId}/tasks`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
    }
    if (state.generation !== generation) return;
    setTaskFormMode(null);
    const successMsg = editingId ? VI.manager.taskUpdated : VI.manager.taskCreated;
    if (msgNode) message(msgNode, "");
    showToast(successMsg, "success");
    await loadManagerTaskBoard(
      targetEventId,
      eventsUiState.tasksClubId,
      generation,
    );
    if (typeof onAfterUpdate === "function") await onAfterUpdate(generation);
  } catch (error) {
    if (state.generation !== generation) return;
    const errorMsg = translateApiError(error);
    if (msgNode) message(msgNode, "");
    showToast(errorMsg, "error");
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
}

export async function handleManagerTaskAction(event, onAfterUpdate) {
  const editBtn = event.target.closest("button[data-mgr-task-edit]");
  const doneBtn = event.target.closest("button[data-mgr-task-done]");
  if (!editBtn && !doneBtn) return;
  const msgNode = $("#manager-tasks-message");
  if (editBtn) {
    const taskItem = eventsUiState.managedTasksById.get(Number(editBtn.dataset.mgrTaskEdit));
    if (taskItem) {
      setTaskFormMode(taskItem);
      if (msgNode) message(msgNode, VI.manager.editingTaskStatus(taskItem.title));
    }
    return;
  }
  const generation = state.generation;
  doneBtn.disabled = true;
  try {
    await api(`/api/v1/event-tasks/${doneBtn.dataset.mgrTaskDone}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: "DONE" }),
    });
    if (state.generation !== generation) return;
    if (msgNode) message(msgNode, "");
    showToast(VI.manager.taskMarkedDone, "success");
    await loadManagerTaskBoard(
      eventsUiState.tasksEventId,
      eventsUiState.tasksClubId,
      generation,
    );
    if (typeof onAfterUpdate === "function") await onAfterUpdate(generation);
  } catch (error) {
    if (state.generation !== generation) return;
    doneBtn.disabled = false;
    const errorMsg = translateApiError(error);
    if (msgNode) message(msgNode, "");
    showToast(errorMsg, "error");
  }
}
