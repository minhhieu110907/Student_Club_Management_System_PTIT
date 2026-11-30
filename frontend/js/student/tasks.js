import { api } from "../core/api-client.js";
import { eventsUiState, state } from "../core/state.js";
import { VI, formatDateTime, translateApiError, translateStatus } from "../locales/vi.js";
import {
  $,
  badgeClassForStatus,
  escapeHtml,
  message,
  renderPagination,
  setStatValue,
} from "../shared/dom.js";
import { showToast } from "../shared/toast.js";

export function myTaskCard(task) {
  const options = ["TODO", "IN_PROGRESS", "DONE"]
    .map(
      (s) =>
        `<option value="${s}" ${task.status === s ? "selected" : ""}>${escapeHtml(translateStatus(s))}</option>`,
    )
    .join("");
  const dueText = task.due_at
    ? ` • ${VI.student.dueLabel} ${escapeHtml(formatDateTime(task.due_at))}`
    : "";
  return `<article class="card">
    <div class="card-heading">
      <h3>${escapeHtml(task.title)}</h3>
      <span class="badge ${badgeClassForStatus(task.status)}">${escapeHtml(translateStatus(task.status))}</span>
    </div>
    <p class="meta">${escapeHtml(task.event_title)} (${escapeHtml(task.club_name)})${dueText}</p>
    ${task.description ? `<p>${escapeHtml(task.description)}</p>` : ""}
    <div class="actions">
      <select data-my-task-select="${task.id}" aria-label="${escapeHtml(VI.student.taskStatusSelectLabel)}">${options}</select>
      <button type="button" class="primary-action" data-my-task-save="${task.id}">${escapeHtml(VI.student.taskUpdateButton)}</button>
    </div>
  </article>`;
}

export async function loadMyTasks(generation = state.generation) {
  const listNode = $("#my-tasks-list");
  if (!listNode) return;
  const pageSize = 20;
  const params = new URLSearchParams({
    page: String(eventsUiState.myTasksPage),
    page_size: String(pageSize),
  });
  if (eventsUiState.myTasksStatus) {
    params.set("status", eventsUiState.myTasksStatus);
  }
  const data = await api(`/api/v1/event-tasks/mine?${params.toString()}`);
  if (state.generation !== generation) return;

  setStatValue("#stat-student-tasks", data.total || 0);

  listNode.className = "cards";
  listNode.innerHTML =
    data.items && data.items.length
      ? data.items.map((item) => myTaskCard(item)).join("")
      : `<p class="empty">${escapeHtml(VI.student.noMyTasks)}</p>`;
  renderPagination(
    $("#my-tasks-pagination"),
    data.page || eventsUiState.myTasksPage,
    data.page_size || pageSize,
    data.total || 0,
    "my-tasks",
  );
}

export async function handleMyTaskAction(event, onAfterUpdate) {
  const saveBtn = event.target.closest("button[data-my-task-save]");
  if (!saveBtn) return;
  const taskId = Number(saveBtn.dataset.myTaskSave);
  const select = document.querySelector(`select[data-my-task-select="${taskId}"]`);
  const statusValue = select ? select.value : "DONE";
  const generation = state.generation;
  const msgNode = $("#my-tasks-message");
  saveBtn.disabled = true;
  if (msgNode) message(msgNode, VI.student.updatingTask);
  try {
    await api(`/api/v1/event-tasks/${taskId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: statusValue }),
    });
    if (state.generation !== generation) return;
    if (msgNode) message(msgNode, "");
    showToast(VI.student.taskUpdated, "success");
    await loadMyTasks(generation);
    if (typeof onAfterUpdate === "function") {
      await onAfterUpdate(generation);
    }
  } catch (error) {
    if (state.generation !== generation) return;
    saveBtn.disabled = false;
    const errorMsg = translateApiError(error);
    if (msgNode) message(msgNode, errorMsg, "error");
    showToast(errorMsg, "error");
  }
}
