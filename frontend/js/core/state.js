export const state = {
  accessToken: null,
  user: null,
  generation: 0,
  workspace: "student", // "student" | "manager" | "admin"
  activeSection: "overview",
  managerClubId: null,
  memberships: [],
  clubsCatalog: [],
  clubSearchQuery: "",
};

export const eventsUiState = {
  eventsPage: 1,
  eventsVisibility: "",
  eventsClubId: "",
  eventsUpcomingOnly: false,
  eventsSearch: "",
  myRegsPage: 1,
  myRegsStatus: "",
  myTasksPage: 1,
  myTasksStatus: "",
  mgrEventsPage: 1,
  mgrEventsStatus: "",
  mgrMembersPage: 1,
  mgrMembersSearch: "",
  participantsEventId: null,
  participantsPage: 1,
  participantsStatus: "",
  tasksEventId: null,
  tasksClubId: null,
  mgrTasksPage: 1,
  mgrTasksStatus: "",
  mgrTasksAssignee: "",
  editingTaskId: null,
  managedTasksById: new Map(),
  editingEvent: null,
  managedEventsById: new Map(),
  adminClubsPage: 1,
  adminClubsStatus: "",
  adminClubsSearch: "",
  adminAuditPage: 1,
  adminAuditAction: "",
};

export const aiUiState = {
  conversationId: null,
  conversations: [],
  conversationsPage: 1,
  messages: [],
  pendingKey: null,
  pendingMessage: null,
  pendingConversationId: null,
  abortController: null,
};

export function resetEventsUiState() {
  eventsUiState.eventsPage = 1;
  eventsUiState.eventsVisibility = "";
  eventsUiState.eventsClubId = "";
  eventsUiState.eventsUpcomingOnly = false;
  eventsUiState.myRegsPage = 1;
  eventsUiState.myRegsStatus = "";
  eventsUiState.myTasksPage = 1;
  eventsUiState.myTasksStatus = "";
  eventsUiState.mgrEventsPage = 1;
  eventsUiState.mgrEventsStatus = "";
  eventsUiState.mgrMembersPage = 1;
  eventsUiState.participantsEventId = null;
  eventsUiState.participantsPage = 1;
  eventsUiState.participantsStatus = "";
  eventsUiState.tasksEventId = null;
  eventsUiState.tasksClubId = null;
  eventsUiState.mgrTasksPage = 1;
  eventsUiState.mgrTasksStatus = "";
  eventsUiState.editingTaskId = null;
  eventsUiState.managedTasksById.clear();
  eventsUiState.editingEvent = null;
  eventsUiState.managedEventsById.clear();
}

export function resetAiStateOnly() {
  if (aiUiState.abortController) {
    aiUiState.abortController.abort();
    aiUiState.abortController = null;
  }
  aiUiState.conversationId = null;
  aiUiState.conversations = [];
  aiUiState.conversationsPage = 1;
  aiUiState.messages = [];
  aiUiState.pendingKey = null;
  aiUiState.pendingMessage = null;
  aiUiState.pendingConversationId = null;
}

export function replaceSessionState(accessToken) {
  state.generation += 1;
  state.accessToken = accessToken;
  state.user = null;
  state.workspace = "student";
  state.activeSection = "overview";
  state.managerClubId = null;
  state.memberships = [];
  state.clubsCatalog = [];
  state.clubSearchQuery = "";
  resetEventsUiState();
  resetAiStateOnly();
}

export function invalidateSessionState() {
  state.generation += 1;
  state.accessToken = null;
  state.user = null;
  state.workspace = "student";
  state.activeSection = "overview";
  state.managerClubId = null;
  state.memberships = [];
  state.clubsCatalog = [];
  state.clubSearchQuery = "";
  resetEventsUiState();
  resetAiStateOnly();
}
