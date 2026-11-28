import { loadAdmin, reviewClubRequest } from "./admin/requests.js";
import { api, refreshAccessToken } from "./core/api-client.js";
import {
  establishSession as authEstablishSession,
  invalidateSession,
  login as authLogin,
  logout,
  registerStudent,
  replaceSession,
  resetAiUiState,
  setAfterAiReset,
  setPasswordVisibility,
  toggleAuthMode,
} from "./core/auth.js";
import { aiUiState, eventsUiState, state } from "./core/state.js";
import {
  VI,
  formatDateTime,
  formatNumber,
  translateApiError,
  translateRole,
  translateStatus,
  translateToolName,
  translateVisibility,
} from "./locales/vi.js";
import {
  getManagedMemberships,
  loadManagerClubsAndMembers,
  reviewMembershipApplication,
} from "./manager/clubs.js";
import {
  createClubEvent,
  handleManagerEventAction,
  loadEventParticipants,
  loadManagerEvents,
  setEventFormMode,
} from "./manager/events.js";
import {
  handleManagerTaskAction,
  loadManagerTaskBoard,
  setTaskFormMode,
  submitManagerTask,
} from "./manager/tasks.js";
import { $, escapeHtml, message, showView } from "./shared/dom.js";
import {
  loadAiConversations,
  openAiConversation,
  renderAiChatHistory,
  resetAiUiDom,
  startNewAiConversation,
  submitAiChat,
} from "./student/ai.js";
import {
  leaveClub,
  loadStudentClubsSection,
  renderDiscovery,
  submitClubRequest,
  submitMembershipApplication,
} from "./student/clubs.js";
import {
  handleEventAction,
  loadStudentEventsAndRegistrations,
  syncEventClubFilterOptions,
} from "./student/events.js";
import { handleMyTaskAction, loadMyTasks } from "./student/tasks.js";

setAfterAiReset(resetAiUiDom);

function navigateSection(sectionName) {
  state.activeSection = sectionName;
  const activeViewSelector =
    state.workspace === "manager"
      ? "#manager-view"
      : state.workspace === "admin"
        ? "#admin-view"
        : "#student-view";
  const viewRoot = $(activeViewSelector);
  if (!viewRoot || typeof viewRoot.querySelectorAll !== "function") return;

  viewRoot.querySelectorAll("[data-section]").forEach((panel) => {
    const allowed = String(panel.dataset.section || "")
      .split(",")
      .map((s) => s.trim());
    panel.classList.toggle("hidden", !allowed.includes(sectionName));
  });

  viewRoot.querySelectorAll("[data-nav-section]").forEach((btn) => {
    const isActive = btn.dataset.navSection === sectionName;
    btn.classList.toggle("active", isActive);
    btn.setAttribute("aria-current", isActive ? "page" : "false");
  });

  const meta = VI.sectionMeta[state.workspace]?.[sectionName];
  if (meta) {
    const spaceLabel =
      state.workspace === "manager"
        ? `${VI.nav.managerSpace}`
        : state.workspace === "admin"
          ? VI.nav.adminSpace
          : VI.nav.personalSpace;
    const contextNode = $("#topbar-context");
    if (contextNode) contextNode.textContent = `${spaceLabel} / ${meta.title}`;

    if (state.workspace === "student") {
      const titleNode = $("#student-hero-title");
      const leadNode = $("#student-hero-lead");
      if (titleNode) titleNode.textContent = meta.title;
      if (leadNode) leadNode.textContent = meta.lead;
    } else if (state.workspace === "manager") {
      const titleNode = $("#manager-club-heading");
      const leadNode = $("#manager-hero-lead");
      const activeClub = state.memberships.find((m) => m.club.id === state.managerClubId)?.club;
      if (titleNode) {
        titleNode.textContent = activeClub ? `${meta.title} — ${activeClub.name}` : meta.title;
      }
      if (leadNode) leadNode.textContent = meta.lead;
    }
  }

  const sidebar = viewRoot.querySelector(".sidebar");
  sidebar?.classList.remove("mobile-open");
  $("#mobile-menu-toggle")?.setAttribute("aria-expanded", "false");
}

function switchWorkspace(targetWorkspace) {
  if (targetWorkspace === "admin" && state.user?.global_role !== "ADMIN") return;
  if (targetWorkspace === "manager" && !getManagedMemberships().length) return;
  state.workspace = targetWorkspace;
  const summary = $("#session-summary");
  if (summary && state.user) {
    const displayRole =
      targetWorkspace === "manager" ? translateRole("MANAGER") : translateRole(state.user.global_role);
    summary.textContent = `${state.user.full_name} · ${displayRole}`;
  }
  if (targetWorkspace === "admin") {
    showView("#admin-view");
    navigateSection("pending");
  } else if (targetWorkspace === "manager") {
    showView("#manager-view");
    navigateSection("overview");
  } else {
    showView("#student-view");
    navigateSection("overview");
  }
}

async function loadEventsWorkspace(memberships, generation = state.generation) {
  await Promise.all([
    loadStudentEventsAndRegistrations(generation),
    loadMyTasks(generation),
    loadManagerEvents(memberships, generation),
  ]);
}

async function loadStudent(generation = state.generation) {
  const clubResult = await loadStudentClubsSection(generation);
  if (!clubResult || state.generation !== generation) return;

  const { activeClubs, memberships } = clubResult;
  syncEventClubFilterOptions(activeClubs);

  const managed = getManagedMemberships(memberships);
  $("#switch-to-manager-btn")?.classList.toggle("hidden", managed.length === 0);

  await Promise.all([
    loadStudentEventsAndRegistrations(generation),
    loadMyTasks(generation),
    loadAiConversations(generation),
    loadManagerClubsAndMembers(memberships, generation),
    loadManagerEvents(memberships, generation),
  ]);
}

async function loadSessionData(generation = state.generation) {
  const role = state.user.global_role;
  const target = role === "ADMIN" ? $("#admin-message") : $("#student-message");

  try {
    if (role === "ADMIN") {
      await loadAdmin(generation);
    } else {
      await loadStudent(generation);
    }
    if (state.generation !== generation) return;
    message(target, "");
  } catch (error) {
    if (state.generation !== generation) return;
    message(target, VI.auth.loadDataError(translateApiError(error)), "error");
  }
}

async function establishSession() {
  return authEstablishSession(async (generation) => {
    await loadSessionData(generation);
    if (state.generation === generation) {
      navigateSection(state.activeSection);
    }
  });
}

async function login(event) {
  return authLogin(event, async (generation) => {
    await loadSessionData(generation);
    if (state.generation === generation) {
      navigateSection(state.activeSection);
    }
  });
}

async function handlePaginationClick(event) {
  const button = event.target.closest("button[data-page-scope]");
  if (!button || button.disabled) return;
  const delta = button.dataset.pageDir === "next" ? 1 : -1;
  const scope = button.dataset.pageScope;
  if (scope === "events") {
    eventsUiState.eventsPage = Math.max(1, eventsUiState.eventsPage + delta);
    await loadStudentEventsAndRegistrations(state.generation);
  } else if (scope === "my-registrations") {
    eventsUiState.myRegsPage = Math.max(1, eventsUiState.myRegsPage + delta);
    await loadStudentEventsAndRegistrations(state.generation);
  } else if (scope === "my-tasks") {
    eventsUiState.myTasksPage = Math.max(1, eventsUiState.myTasksPage + delta);
    await loadMyTasks(state.generation);
  } else if (scope === "manager-members") {
    eventsUiState.mgrMembersPage = Math.max(1, eventsUiState.mgrMembersPage + delta);
    await loadManagerClubsAndMembers(state.memberships, state.generation);
  } else if (scope === "manager-events") {
    eventsUiState.mgrEventsPage = Math.max(1, eventsUiState.mgrEventsPage + delta);
    await loadManagerEvents(state.memberships, state.generation);
  } else if (scope === "manager-tasks" && eventsUiState.tasksEventId !== null) {
    eventsUiState.mgrTasksPage = Math.max(1, eventsUiState.mgrTasksPage + delta);
    await loadManagerTaskBoard(
      eventsUiState.tasksEventId,
      eventsUiState.tasksClubId,
      state.generation,
    );
  } else if (scope === "participants" && eventsUiState.participantsEventId !== null) {
    eventsUiState.participantsPage = Math.max(1, eventsUiState.participantsPage + delta);
    await loadEventParticipants(eventsUiState.participantsEventId, state.generation);
  }
}

function renderAiSuggestions() {
  const container = $("#ai-suggestions");
  if (!container) return;
  container.innerHTML = VI.ai.suggestions
    .map(
      (prompt) =>
        `<button type="button" class="secondary" data-ai-suggestion="${escapeHtml(prompt)}">${escapeHtml(prompt)}</button>`,
    )
    .join("");
}

function initialize() {
  document.title = VI.app.title;
  renderAiSuggestions();

  $("#login-form")?.addEventListener("submit", login);
  $("#register-form")?.addEventListener("submit", registerStudent);
  $("#show-register-btn")?.addEventListener("click", () => toggleAuthMode(true));
  $("#show-login-btn")?.addEventListener("click", () => toggleAuthMode(false));
  $("#password-toggle")?.addEventListener("click", () =>
    setPasswordVisibility($("#login-password").type === "password"),
  );

  $("#mobile-menu-toggle")?.addEventListener("click", () => {
    const activeView =
      state.workspace === "manager"
        ? "#manager-view"
        : state.workspace === "admin"
          ? "#admin-view"
          : "#student-view";
    const sidebar = $(`${activeView} .sidebar`);
    if (!sidebar) return;
    const isOpen = sidebar.classList.toggle("mobile-open");
    $("#mobile-menu-toggle")?.setAttribute("aria-expanded", String(isOpen));
  });

  document.addEventListener("click", (event) => {
    const navBtn = event.target.closest("[data-nav-section]");
    if (navBtn) {
      navigateSection(navBtn.dataset.navSection);
      return;
    }
    const switchBtn = event.target.closest("[data-workspace-switch]");
    if (switchBtn) {
      switchWorkspace(switchBtn.dataset.workspaceSwitch);
    }
  });

  $("#club-search-input")?.addEventListener("input", (event) => {
    state.clubSearchQuery = event.target.value || "";
    loadStudentClubsSection(state.generation).catch(() => {});
  });

  $("#events-filter-visibility")?.addEventListener("change", (event) => {
    eventsUiState.eventsVisibility = event.target.value || "";
    eventsUiState.eventsPage = 1;
    loadStudentEventsAndRegistrations(state.generation);
  });
  $("#events-filter-club")?.addEventListener("change", (event) => {
    eventsUiState.eventsClubId = event.target.value || "";
    eventsUiState.eventsPage = 1;
    loadStudentEventsAndRegistrations(state.generation);
  });
  $("#events-filter-upcoming")?.addEventListener("change", (event) => {
    eventsUiState.eventsUpcomingOnly = Boolean(event.target.checked);
    eventsUiState.eventsPage = 1;
    loadStudentEventsAndRegistrations(state.generation);
  });
  $("#my-regs-filter-status")?.addEventListener("change", (event) => {
    eventsUiState.myRegsStatus = event.target.value || "";
    eventsUiState.myRegsPage = 1;
    loadStudentEventsAndRegistrations(state.generation);
  });
  $("#my-tasks-filter-status")?.addEventListener("change", (event) => {
    eventsUiState.myTasksStatus = event.target.value || "";
    eventsUiState.myTasksPage = 1;
    loadMyTasks(state.generation);
  });

  $("#manager-club-switcher")?.addEventListener("change", (event) => {
    state.managerClubId = Number(event.target.value) || null;
    eventsUiState.mgrEventsPage = 1;
    eventsUiState.mgrMembersPage = 1;
    loadManagerClubsAndMembers(state.memberships, state.generation);
    loadManagerEvents(state.memberships, state.generation);
  });
  $("#manager-events-filter-status")?.addEventListener("change", (event) => {
    eventsUiState.mgrEventsStatus = event.target.value || "";
    eventsUiState.mgrEventsPage = 1;
    loadManagerEvents(state.memberships, state.generation);
  });
  $("#manager-participants-filter-status")?.addEventListener("change", (event) => {
    eventsUiState.participantsStatus = event.target.value || "";
    eventsUiState.participantsPage = 1;
    if (eventsUiState.participantsEventId !== null) {
      loadEventParticipants(eventsUiState.participantsEventId, state.generation);
    }
  });
  $("#scms-detail-body")?.addEventListener("change", (event) => {
    if (event.target.id !== "modal-participants-filter-status") return;
    eventsUiState.participantsStatus = event.target.value || "";
    eventsUiState.participantsPage = 1;
    if (eventsUiState.participantsEventId !== null) {
      loadEventParticipants(eventsUiState.participantsEventId, state.generation);
    }
  });
  $("#scms-detail-body")?.addEventListener("click", handlePaginationClick);
  $("#manager-tasks-filter-status")?.addEventListener("change", (event) => {
    eventsUiState.mgrTasksStatus = event.target.value || "";
    eventsUiState.mgrTasksPage = 1;
    if (eventsUiState.tasksEventId !== null) {
      loadManagerTaskBoard(
        eventsUiState.tasksEventId,
        eventsUiState.tasksClubId,
        state.generation,
      );
    }
  });

  $("#club-request-form")?.addEventListener("submit", (e) => submitClubRequest(e, loadStudent));
  $("#discovery-list")?.addEventListener("submit", (e) =>
    submitMembershipApplication(e, loadStudent),
  );
  $("#membership-list")?.addEventListener("click", (e) => leaveClub(e, loadStudent));
  $("#events-list")?.addEventListener("click", (e) => handleEventAction(e, loadStudent));
  $("#my-registrations-list")?.addEventListener("click", (e) => handleEventAction(e, loadStudent));
  $("#my-tasks-list")?.addEventListener("click", (e) =>
    handleMyTaskAction(e, async (gen) => {
      if (eventsUiState.tasksEventId) {
        await loadManagerTaskBoard(eventsUiState.tasksEventId, eventsUiState.tasksClubId, gen);
      }
    }),
  );

  $("#ai-chat-form")?.addEventListener("submit", submitAiChat);
  $("#ai-new-conversation-btn")?.addEventListener("click", startNewAiConversation);
  $("#ai-conversations-list")?.addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-ai-conv-id]");
    if (btn) openAiConversation(Number(btn.dataset.aiConvId), state.generation);
  });
  $("#ai-suggestions")?.addEventListener("click", (event) => {
    const btn = event.target.closest("button[data-ai-suggestion]");
    if (!btn) return;
    const input = $("#ai-chat-input");
    if (input) {
      input.value = btn.dataset.aiSuggestion || "";
      input.focus();
    }
  });

  $("#manager-membership-list")?.addEventListener("click", (e) =>
    reviewMembershipApplication(e, loadStudent),
  );
  $("#event-create-form")?.addEventListener("submit", (e) => createClubEvent(e, loadStudent));
  $("#event-edit-cancel")?.addEventListener("click", () => setEventFormMode(null));
  $("#event-club-select")?.addEventListener("change", (event) => {
    state.managerClubId = Number(event.target.value) || null;
    eventsUiState.mgrEventsPage = 1;
    loadManagerEvents(state.memberships, state.generation);
  });
  $("#manager-events-list")?.addEventListener("click", (e) =>
    handleManagerEventAction(e, loadStudent, navigateSection),
  );
  $("#task-create-form")?.addEventListener("submit", (e) =>
    submitManagerTask(e, loadMyTasks),
  );
  $("#task-edit-cancel")?.addEventListener("click", () => setTaskFormMode(null));
  $("#manager-tasks-list")?.addEventListener("click", (e) =>
    handleManagerTaskAction(e, loadMyTasks),
  );

  $("#admin-list")?.addEventListener("click", reviewClubRequest);

  [
    "#events-pagination",
    "#my-registrations-pagination",
    "#my-tasks-pagination",
    "#manager-members-pagination",
    "#manager-events-pagination",
    "#manager-participants-pagination",
    "#manager-tasks-pagination",
  ].forEach((selector) => {
    $(selector)?.addEventListener("click", handlePaginationClick);
  });

  $("#logout-student")?.addEventListener("click", logout);
  $("#logout-manager")?.addEventListener("click", logout);
  $("#logout-admin")?.addEventListener("click", logout);

  establishSession();
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  initialize();
}

export {
  aiUiState,
  api,
  createClubEvent,
  eventsUiState,
  formatDateTime,
  formatNumber,
  handleEventAction,
  handleManagerEventAction,
  handleManagerTaskAction,
  handleMyTaskAction,
  handlePaginationClick,
  invalidateSession,
  leaveClub,
  loadAdmin,
  loadEventsWorkspace,
  loadManagerTaskBoard,
  loadMyTasks,
  loadSessionData,
  loadStudent,
  login,
  logout,
  navigateSection,
  refreshAccessToken,
  renderAiChatHistory,
  renderDiscovery,
  replaceSession,
  resetAiUiState,
  reviewClubRequest,
  reviewMembershipApplication,
  setEventFormMode,
  setPasswordVisibility,
  setTaskFormMode,
  state,
  submitAiChat,
  submitClubRequest,
  submitManagerTask,
  submitMembershipApplication,
  switchWorkspace,
  translateApiError,
  translateRole,
  translateStatus,
  translateToolName,
  translateVisibility,
  VI,
};
