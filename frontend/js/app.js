import {
  handleAdminClubAction,
  loadAdmin,
  loadAdminAuditLogs,
  loadAdminClubs,
  reviewClubRequest,
} from "./admin/requests.js";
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
  setRegisterPasswordConfirmVisibility,
  setRegisterPasswordVisibility,
  syncUserChrome,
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
  handleManagerMemberAction,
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
  openChangePasswordModal,
  openProfileModal,
  toggleUserMenu,
} from "./shared/account.js";
import {
  loadNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  toggleNotifMenu,
} from "./shared/notifications.js";
import { showToast } from "./shared/toast.js";
import {
  deleteAiConversation,
  handleAiHistoryClick,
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

const NAV_STORAGE_KEY = "scms_nav_state";
const VALID_SECTIONS = {
  student: new Set([
    "overview",
    "discovery",
    "propose",
    "requests",
    "events",
    "registrations",
    "tasks",
    "ai",
  ]),
  manager: new Set(["overview", "applications", "members", "events", "tasks"]),
  admin: new Set(["pending", "clubs", "audit"]),
};

function saveNavState() {
  if (!state.user) return;
  try {
    if (typeof sessionStorage === "undefined") return;
    sessionStorage.setItem(
      NAV_STORAGE_KEY,
      JSON.stringify({
        userId: state.user.id,
        workspace: state.workspace,
        activeSection: state.activeSection,
        managerClubId: state.managerClubId,
      }),
    );
  } catch {
    // Ignore storage quota or privacy errors.
  }
}

function readSavedNavState(userId) {
  try {
    if (typeof sessionStorage === "undefined") return null;
    const raw = sessionStorage.getItem(NAV_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.userId !== userId) return null;
    return parsed;
  } catch {
    return null;
  }
}

function navigateSection(sectionName) {
  state.activeSection = sectionName;
  saveNavState();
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

  if (state.workspace === "student" && sectionName === "ai" && !aiUiState.messages.length) {
    renderAiChatHistory(false);
  }

  const sidebar = viewRoot.querySelector(".sidebar");
  sidebar?.classList.remove("mobile-open");
  $("#mobile-sidebar-backdrop")?.classList.add("hidden");
  $("#mobile-menu-toggle")?.setAttribute("aria-expanded", "false");
}

function switchWorkspace(targetWorkspace) {
  if (targetWorkspace === "admin" && state.user?.global_role !== "ADMIN") return;
  if (targetWorkspace === "manager" && !getManagedMemberships().length) return;
  state.workspace = targetWorkspace;
  syncUserChrome(targetWorkspace === "manager" ? "MANAGER" : null);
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
  if (state.workspace === "manager" && managed.length === 0) {
    switchWorkspace("student");
    showToast("Bạn không còn là quản lý của câu lạc bộ nào nữa.", "info");
  }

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
    const saved = readSavedNavState(state.user?.id);
    if (state.user?.global_role !== "ADMIN" && saved?.managerClubId) {
      state.managerClubId = Number(saved.managerClubId) || null;
    }
    await loadSessionData(generation);
    if (state.generation !== generation) return;

    if (state.user?.global_role === "ADMIN") {
      if (saved?.workspace === "admin" && VALID_SECTIONS.admin.has(saved.activeSection)) {
        state.activeSection = saved.activeSection;
      }
      navigateSection(state.activeSection);
      return;
    }

    if (
      saved?.workspace === "manager" &&
      getManagedMemberships(state.memberships).length > 0
    ) {
      state.workspace = "manager";
      syncUserChrome("MANAGER");
      showView("#manager-view");
      const targetSection = VALID_SECTIONS.manager.has(saved.activeSection)
        ? saved.activeSection
        : "overview";
      navigateSection(targetSection);
      return;
    }

    const studentSection =
      saved?.workspace === "student" && VALID_SECTIONS.student.has(saved.activeSection)
        ? saved.activeSection
        : state.activeSection;
    navigateSection(studentSection);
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
  } else if (scope === "admin-clubs") {
    eventsUiState.adminClubsPage = Math.max(1, eventsUiState.adminClubsPage + delta);
    await loadAdminClubs(state.generation);
  } else if (scope === "admin-audit") {
    eventsUiState.adminAuditPage = Math.max(1, eventsUiState.adminAuditPage + delta);
    await loadAdminAuditLogs(state.generation);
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
  renderAiChatHistory(false);

  $("#login-form")?.addEventListener("submit", login);
  $("#register-form")?.addEventListener("submit", registerStudent);
  $("#show-register-btn")?.addEventListener("click", () => toggleAuthMode(true));
  $("#show-login-btn")?.addEventListener("click", () => toggleAuthMode(false));
  $("#password-toggle")?.addEventListener("click", () =>
    setPasswordVisibility($("#login-password").type === "password"),
  );
  $("#register-password-toggle")?.addEventListener("click", () =>
    setRegisterPasswordVisibility($("#register-password")?.type === "password"),
  );
  $("#register-password-confirm-toggle")?.addEventListener("click", () =>
    setRegisterPasswordConfirmVisibility($("#register-password-confirm")?.type === "password"),
  );

  const closeMobileSidebar = () => {
    document.querySelectorAll(".sidebar.mobile-open").forEach((node) => {
      node.classList.remove("mobile-open");
    });
    $("#mobile-sidebar-backdrop")?.classList.add("hidden");
    $("#mobile-menu-toggle")?.setAttribute("aria-expanded", "false");
  };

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
    $("#mobile-sidebar-backdrop")?.classList.toggle("hidden", !isOpen);
    $("#mobile-menu-toggle")?.setAttribute("aria-expanded", String(isOpen));
  });

  $("#mobile-sidebar-backdrop")?.addEventListener("click", closeMobileSidebar);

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
    saveNavState();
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
  $("#manager-tasks-event-select")?.addEventListener("change", (event) => {
    const nextEventId = Number(event.target.value || 0);
    const activeClubId =
      eventsUiState.tasksClubId || Number($("#manager-club-select")?.value || 0);
    if (!nextEventId || !activeClubId) return;
    eventsUiState.mgrTasksPage = 1;
    setTaskFormMode(null);
    loadManagerTaskBoard(nextEventId, activeClubId, state.generation);
  });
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
  $("#manager-tasks-filter-assignee")?.addEventListener("change", (event) => {
    eventsUiState.mgrTasksAssignee = event.target.value || "";
    if (eventsUiState.tasksEventId !== null) {
      loadManagerTaskBoard(
        eventsUiState.tasksEventId,
        eventsUiState.tasksClubId,
        state.generation,
      );
    }
  });
  const debounce = (fn, delayMs = 250) => {
    let timer = null;
    return (...args) => {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        fn(...args);
      }, delayMs);
    };
  };
  const onEventsSearch = debounce((value) => {
    eventsUiState.eventsSearch = value || "";
    loadStudentEventsAndRegistrations(state.generation);
  });
  const onManagerMembersSearch = debounce((value) => {
    eventsUiState.mgrMembersSearch = value.trim();
    eventsUiState.mgrMembersPage = 1;
    loadManagerClubsAndMembers(state.memberships, state.generation);
  });
  const onAdminClubsSearch = debounce((value) => {
    eventsUiState.adminClubsSearch = value.trim();
    eventsUiState.adminClubsPage = 1;
    loadAdminClubs(state.generation);
  });

  $("#events-search")?.addEventListener("input", (event) => {
    onEventsSearch(event.target.value || "");
  });
  $("#manager-members-search")?.addEventListener("input", (event) => {
    onManagerMembersSearch(event.target.value || "");
  });
  $("#admin-clubs-search")?.addEventListener("input", (event) => {
    onAdminClubsSearch(event.target.value || "");
  });
  $("#admin-clubs-filter-status")?.addEventListener("change", (event) => {
    eventsUiState.adminClubsStatus = event.target.value || "";
    eventsUiState.adminClubsPage = 1;
    loadAdminClubs(state.generation);
  });
  $("#admin-audit-filter-action")?.addEventListener("change", (event) => {
    eventsUiState.adminAuditAction = event.target.value || "";
    eventsUiState.adminAuditPage = 1;
    loadAdminAuditLogs(state.generation);
  });

  $("#club-request-form")?.addEventListener("submit", (e) => submitClubRequest(e, loadStudent));
  $("#discovery-list")?.addEventListener("submit", (e) =>
    submitMembershipApplication(e, loadStudent),
  );
  $("#membership-list")?.addEventListener("click", (e) => leaveClub(e, loadStudent));
  $("#events-list")?.addEventListener("click", (e) => handleEventAction(e, loadStudent));
  $("#events-list")?.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-event-card]")) {
      e.preventDefault();
      handleEventAction(e, loadStudent);
    }
  });
  $("#my-registrations-list")?.addEventListener("click", (e) => handleEventAction(e, loadStudent));
  $("#my-registrations-list")?.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-event-card]")) {
      e.preventDefault();
      handleEventAction(e, loadStudent);
    }
  });
  $("#my-tasks-list")?.addEventListener("click", (e) =>
    handleMyTaskAction(e, async (gen) => {
      if (eventsUiState.tasksEventId) {
        await loadManagerTaskBoard(eventsUiState.tasksEventId, eventsUiState.tasksClubId, gen);
      }
    }),
  );

  $("#ai-chat-history")?.addEventListener("click", handleAiHistoryClick);
  $("#ai-chat-form")?.addEventListener("submit", submitAiChat);
  $("#ai-chat-input")?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      $("#ai-chat-form")?.requestSubmit();
    }
  });
  $("#ai-new-conversation-btn")?.addEventListener("click", startNewAiConversation);
  $("#ai-conversations-list")?.addEventListener("click", (event) => {
    const menuBtn = event.target.closest("button[data-ai-conv-menu]");
    if (menuBtn) {
      event.stopPropagation();
      const convId = menuBtn.dataset.aiConvMenu;
      const targetPanel = $(`[data-ai-conv-menu-panel="${convId}"]`);
      const willOpen = targetPanel ? targetPanel.classList.contains("hidden") : false;
      document.querySelectorAll("[data-ai-conv-menu-panel]").forEach((panel) => {
        panel.classList.add("hidden");
      });
      document.querySelectorAll("[data-ai-conv-menu]").forEach((btn) => {
        btn.setAttribute("aria-expanded", "false");
      });
      if (targetPanel && willOpen) {
        const rect = menuBtn.getBoundingClientRect();
        const menuHeight = 52;
        const menuWidth = 156;
        const top =
          rect.bottom + menuHeight + 8 > window.innerHeight
            ? Math.max(8, rect.top - menuHeight)
            : rect.bottom + 4;
        const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth));
        targetPanel.style.top = `${top}px`;
        targetPanel.style.left = `${left}px`;
        targetPanel.classList.remove("hidden");
        menuBtn.setAttribute("aria-expanded", "true");
      }
      return;
    }
    const deleteBtn = event.target.closest("button[data-ai-conv-delete]");
    if (deleteBtn) {
      document.querySelectorAll("[data-ai-conv-menu-panel]").forEach((panel) => {
        panel.classList.add("hidden");
      });
      deleteAiConversation(
        Number(deleteBtn.dataset.aiConvDelete),
        deleteBtn.dataset.aiConvTitle || "",
        state.generation,
      );
      return;
    }
    const btn = event.target.closest("button[data-ai-conv-id]");
    if (btn) openAiConversation(Number(btn.dataset.aiConvId), state.generation);
  });
  $("#ai-conversations-list")?.addEventListener("scroll", () => {
    document.querySelectorAll("[data-ai-conv-menu-panel]").forEach((panel) => {
      panel.classList.add("hidden");
    });
    document.querySelectorAll("[data-ai-conv-menu]").forEach((btn) => {
      btn.setAttribute("aria-expanded", "false");
    });
  });

  $("#manager-membership-list")?.addEventListener("click", (e) =>
    reviewMembershipApplication(e, loadStudent),
  );
  $("#manager-members-list")?.addEventListener("click", (e) =>
    handleManagerMemberAction(e, loadStudent),
  );
  $("#event-create-form")?.addEventListener("submit", (e) => createClubEvent(e, loadStudent));
  $("#event-edit-cancel")?.addEventListener("click", () => setEventFormMode(null));
  $("#event-club-select")?.addEventListener("change", (event) => {
    state.managerClubId = Number(event.target.value) || null;
    eventsUiState.mgrEventsPage = 1;
    saveNavState();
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
  $("#admin-clubs-list")?.addEventListener("click", handleAdminClubAction);

  [
    "#events-pagination",
    "#my-registrations-pagination",
    "#my-tasks-pagination",
    "#manager-members-pagination",
    "#manager-events-pagination",
    "#manager-participants-pagination",
    "#manager-tasks-pagination",
    "#admin-clubs-pagination",
    "#admin-audit-pagination",
  ].forEach((selector) => {
    $(selector)?.addEventListener("click", handlePaginationClick);
  });

  $("#notif-menu-trigger")?.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleUserMenu(false);
    toggleNotifMenu();
    if (!$("#notif-menu-dropdown")?.classList.contains("hidden")) {
      loadNotifications(state.generation);
    }
  });
  $("#notif-mark-all-btn")?.addEventListener("click", () => {
    markAllNotificationsRead(state.generation);
  });
  $("#notif-list")?.addEventListener("click", (event) => {
    const itemBtn = event.target.closest("button[data-notif-id]");
    if (!itemBtn) return;
    if (itemBtn.dataset.notifRead === "0") {
      markNotificationRead(Number(itemBtn.dataset.notifId), state.generation);
    }
    const type = itemBtn.dataset.notifType || "";
    const summaryText = itemBtn.querySelector(".notif-item-text")?.textContent?.trim() || "";
    toggleNotifMenu(false);
    let navigated = false;
    if (state.workspace === "student") {
      if (
        type === "CLUB_REQUEST_DECIDED" ||
        type === "MEMBERSHIP_DECIDED" ||
        type === "MEMBERSHIP_APPROVED" ||
        type === "DEMO_MEMBERSHIP_UPDATE" ||
        type === "CLUB_MEMBER_ROLE_CHANGED" ||
        type === "CLUB_MEMBER_REMOVED"
      ) {
        navigateSection("requests");
        navigated = true;
      } else if (type === "EVENT_CANCELLED" || type === "EVENT_REGISTRATION_CONFIRMED") {
        navigateSection("registrations");
        navigated = true;
      } else if (type === "EVENT_PUBLISHED" || type === "DEMO_EVENT_REMINDER") {
        navigateSection("events");
        navigated = true;
      } else if (type === "TASK_ASSIGNED") {
        navigateSection("tasks");
        navigated = true;
      } else if (
        type === "MEMBERSHIP_SUBMITTED" ||
        type === "MEMBERSHIP_APPLICATION_SUBMITTED" ||
        type === "MEMBER_LEFT_CLUB"
      ) {
        if (getManagedMemberships().length) {
          switchWorkspace("manager");
          navigateSection(type === "MEMBER_LEFT_CLUB" ? "members" : "applications");
          navigated = true;
        }
      } else if (type === "TASK_STATUS_UPDATED") {
        if (getManagedMemberships().length) {
          switchWorkspace("manager");
          navigateSection("tasks");
          navigated = true;
        }
      } else if (type === "CLUB_STATUS_CHANGED") {
        if (getManagedMemberships().length) {
          switchWorkspace("manager");
          navigateSection("overview");
          navigated = true;
        }
      }
    } else if (state.workspace === "manager") {
      if (type === "MEMBERSHIP_SUBMITTED" || type === "MEMBERSHIP_APPLICATION_SUBMITTED") {
        navigateSection("applications");
        navigated = true;
      } else if (type === "MEMBER_LEFT_CLUB") {
        navigateSection("members");
        navigated = true;
      } else if (type === "TASK_STATUS_UPDATED") {
        navigateSection("tasks");
        navigated = true;
      } else if (type === "CLUB_STATUS_CHANGED") {
        navigateSection("overview");
        navigated = true;
      } else if (
        type === "CLUB_MEMBER_ROLE_CHANGED" ||
        type === "CLUB_MEMBER_REMOVED" ||
        type === "DEMO_MEMBERSHIP_UPDATE"
      ) {
        switchWorkspace("student");
        navigateSection("requests");
        navigated = true;
      } else if (type === "DEMO_EVENT_REMINDER" || type === "EVENT_PUBLISHED") {
        switchWorkspace("student");
        navigateSection("events");
        navigated = true;
      } else if (type === "TASK_ASSIGNED") {
        switchWorkspace("student");
        navigateSection("tasks");
        navigated = true;
      }
    } else if (state.workspace === "admin") {
      if (type === "CLUB_REQUEST_SUBMITTED" || type === "CLUB_CREATION_REQUEST_SUBMITTED") {
        navigateSection("pending");
        navigated = true;
      } else if (type === "CLUB_STATUS_CHANGED") {
        navigateSection("clubs");
        navigated = true;
      }
    }
    if (summaryText) {
      showToast(summaryText, "info");
    }
  });

  $("#user-menu-trigger")?.addEventListener("click", (event) => {
    event.stopPropagation();
    toggleNotifMenu(false);
    toggleUserMenu();
  });
  $("#user-menu-profile")?.addEventListener("click", () =>
    openProfileModal(async (gen) => {
      if (state.workspace === "admin") {
        await loadAdmin(gen);
      } else {
        await loadStudent(gen);
      }
    }),
  );
  $("#user-menu-password")?.addEventListener("click", openChangePasswordModal);
  $("#user-menu-logout")?.addEventListener("click", () => {
    toggleUserMenu(false);
    logout();
  });
  document.addEventListener("click", (event) => {
    if (!event.target.closest("#user-menu-wrap")) {
      toggleUserMenu(false);
    }
    if (!event.target.closest("#notif-menu-wrap")) {
      toggleNotifMenu(false);
    }
    if (!event.target.closest(".ai-conv-row")) {
      document.querySelectorAll("[data-ai-conv-menu-panel]").forEach((panel) => {
        panel.classList.add("hidden");
      });
      document.querySelectorAll("[data-ai-conv-menu]").forEach((btn) => {
        btn.setAttribute("aria-expanded", "false");
      });
    }
    if (event.target.closest("[data-sidebar-close]")) {
      closeMobileSidebar();
    }
    if (event.target.closest("[data-quick-logout]")) {
      closeMobileSidebar();
      logout();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeMobileSidebar();
      toggleUserMenu(false);
      toggleNotifMenu(false);
      document.querySelectorAll("[data-ai-conv-menu-panel]").forEach((panel) => {
        panel.classList.add("hidden");
      });
      document.querySelectorAll("[data-ai-conv-menu]").forEach((btn) => {
        btn.setAttribute("aria-expanded", "false");
      });
    }
  });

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
