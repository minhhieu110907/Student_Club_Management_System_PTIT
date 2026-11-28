import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
globalThis.location = { origin: "http://localhost:8080" };

const auth = await import("./app.js");

function response(status, body = {}) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, reject, resolve };
}

function domNode() {
  return {
    classList: { add() {}, remove() {}, toggle() {} },
    className: "",
    focusOptions: null,
    setAttribute(name, value) {
      this[name] = value;
    },
    focus(options) {
      this.focusOptions = options;
    },
    textContent: "",
    type: "password",
  };
}

function installDom() {
  const nodes = new Map([
    ["#admin-message", domNode()],
    ["#admin-view", domNode()],
    ["#login-message", domNode()],
    ["#login-password", domNode()],
    ["#login-view", domNode()],
    ["#password-toggle", domNode()],
    ["#request-list", domNode()],
    ["#club-list", domNode()],
    ["#discovery-list", domNode()],
    ["#manager-membership-list", domNode()],
    ["#manager-message", domNode()],
    ["#manager-panel", domNode()],
    ["#membership-application-list", domNode()],
    ["#membership-list", domNode()],
    ["#admin-list", domNode()],
    ["#session-summary", domNode()],
    ["#student-message", domNode()],
    ["#student-view", domNode()],
    ["#events-list", domNode()],
    ["#events-pagination", domNode()],
    ["#my-registrations-list", domNode()],
    ["#my-registrations-pagination", domNode()],
    ["#events-message", domNode()],
    ["#event-detail-panel", domNode()],
    ["#ai-chat-form", domNode()],
    ["#ai-chat-input", { ...domNode(), value: "" }],
    ["#ai-chat-history", domNode()],
    ["#ai-chat-message", domNode()],
    ["#ai-chat-submit", domNode()],
    ["#event-create-form", domNode()],
    ["#event-submit-btn", domNode()],
    ["#event-edit-cancel", domNode()],
    ["#manager-events-panel", domNode()],
    ["#manager-events-list", domNode()],
    ["#manager-events-pagination", domNode()],
    ["#manager-participants-list", domNode()],
    ["#manager-participants-pagination", domNode()],
    ["#manager-events-message", domNode()],
    ["#event-club-select", domNode()],
    ["#my-tasks-list", domNode()],
    ["#my-tasks-pagination", domNode()],
    ["#my-tasks-message", domNode()],
    ["#manager-tasks-panel", domNode()],
    ["#manager-tasks-event-title", domNode()],
    ["#manager-task-progress", domNode()],
    ["#task-create-form", domNode()],
    ["#task-assignee-select", domNode()],
    ["#task-submit-btn", domNode()],
    ["#task-edit-cancel", domNode()],
    ["#manager-tasks-list", domNode()],
    ["#manager-tasks-pagination", domNode()],
    ["#manager-tasks-message", domNode()],
    ["[data-password-icon='eye']", domNode()],
    ["[data-password-icon='eye-off']", domNode()],
  ]);
  global.document = { querySelector: (selector) => nodes.get(selector) };
  return nodes;
}

test.afterEach(() => {
  auth.invalidateSession();
  auth.state.user = null;
  delete global.document;
  delete global.fetch;
  delete global.FormData;
});

test("two concurrent 401 responses share one refresh and retry with the new token", async () => {
  auth.replaceSession("old-token");
  const refresh = deferred();
  let refreshCalls = 0;
  const authorizations = [];
  global.fetch = async (url, options = {}) => {
    if (url === "/api/v1/auth/refresh") {
      refreshCalls += 1;
      return refresh.promise;
    }
    authorizations.push(options.headers.Authorization);
    if (options.headers.Authorization === "Bearer old-token")
      return response(401, { message: "Unauthorized" });
    return response(200, { path: url });
  };

  const requests = Promise.all([auth.api("/one"), auth.api("/two")]);
  await Promise.resolve();
  assert.equal(refreshCalls, 1);
  refresh.resolve(response(200, { access_token: "new-token" }));

  assert.deepEqual(await requests, [{ path: "/one" }, { path: "/two" }]);
  assert.deepEqual(authorizations, [
    "Bearer old-token",
    "Bearer old-token",
    "Bearer new-token",
    "Bearer new-token",
  ]);
  assert.equal(refreshCalls, 1);
});

test("a delayed 401 for the old token retries with the installed token without refreshing again", async () => {
  auth.replaceSession("old-token");
  const delayed = deferred();
  let refreshCalls = 0;
  const authorizations = [];
  global.fetch = async (url, options = {}) => {
    if (url === "/api/v1/auth/refresh") {
      refreshCalls += 1;
      return response(200, { access_token: "new-token" });
    }
    authorizations.push(`${url}:${options.headers.Authorization}`);
    if (url === "/slow" && options.headers.Authorization === "Bearer old-token")
      return delayed.promise;
    if (options.headers.Authorization === "Bearer old-token")
      return response(401, { message: "Unauthorized" });
    return response(200, { path: url });
  };

  const slow = auth.api("/slow");
  assert.deepEqual(await auth.api("/fast"), { path: "/fast" });
  delayed.resolve(response(401, { message: "Unauthorized" }));
  assert.deepEqual(await slow, { path: "/slow" });
  assert.equal(refreshCalls, 1);
  assert.deepEqual(authorizations, [
    "/slow:Bearer old-token",
    "/fast:Bearer old-token",
    "/fast:Bearer new-token",
    "/slow:Bearer new-token",
  ]);
});

test("refresh failure stops after one attempt", async () => {
  auth.replaceSession("expired-token");
  let apiCalls = 0;
  let refreshCalls = 0;
  global.fetch = async (url) => {
    if (url === "/api/v1/auth/refresh") {
      refreshCalls += 1;
      return response(401, { message: "Refresh rejected" });
    }
    apiCalls += 1;
    return response(401, { message: "Unauthorized" });
  };

  await assert.rejects(auth.api("/protected"), /Unauthorized/);
  assert.equal(apiCalls, 1);
  assert.equal(refreshCalls, 1);
});

test("refresh network failure stops after one attempt", async () => {
  auth.replaceSession("expired-token");
  let apiCalls = 0;
  let refreshCalls = 0;
  global.fetch = async (url) => {
    if (url === "/api/v1/auth/refresh") {
      refreshCalls += 1;
      throw new TypeError("Network unavailable");
    }
    apiCalls += 1;
    return response(401, { message: "Unauthorized" });
  };

  await assert.rejects(auth.api("/protected"), /Unauthorized/);
  assert.equal(apiCalls, 1);
  assert.equal(refreshCalls, 1);
});

test("a refresh completing after successful logout cannot restore credentials", async () => {
  const nodes = installDom();
  auth.replaceSession("old-token");
  auth.state.user = { global_role: "STUDENT" };
  const refresh = deferred();
  global.fetch = async (url) => {
    if (url === "/api/v1/auth/refresh") return refresh.promise;
    if (url === "/api/v1/auth/logout") return response(204);
    throw new Error(`Unexpected URL: ${url}`);
  };

  const staleRefresh = auth.refreshAccessToken();
  await auth.logout();
  refresh.resolve(response(200, { access_token: "stale-token" }));

  assert.equal(await staleRefresh, false);
  assert.equal(auth.state.accessToken, null);
  assert.equal(nodes.get("#session-summary").textContent, "Chưa đăng nhập");
});

test("a replacement login session cannot be overwritten by an older refresh", async () => {
  auth.replaceSession("old-token");
  const refresh = deferred();
  global.fetch = async () => refresh.promise;

  const staleRefresh = auth.refreshAccessToken();
  auth.replaceSession("login-token");
  refresh.resolve(response(200, { access_token: "stale-token" }));

  assert.equal(await staleRefresh, false);
  assert.equal(auth.state.accessToken, "login-token");
});

test("a replacement session can start its own refresh while an old refresh is pending", async () => {
  auth.replaceSession("old-token");
  const oldRefresh = deferred();
  let refreshCalls = 0;
  global.fetch = async () => {
    refreshCalls += 1;
    if (refreshCalls === 1) return oldRefresh.promise;
    return response(200, { access_token: "replacement-refreshed-token" });
  };

  const staleRefresh = auth.refreshAccessToken();
  auth.replaceSession("login-token");
  assert.equal(await auth.refreshAccessToken(), true);
  oldRefresh.resolve(response(200, { access_token: "stale-token" }));

  assert.equal(await staleRefresh, false);
  assert.equal(auth.state.accessToken, "replacement-refreshed-token");
  assert.equal(refreshCalls, 2);
});

test("a request from a replaced session is not retried with the replacement login", async () => {
  auth.replaceSession("old-token");
  const oldRequest = deferred();
  let refreshCalls = 0;
  let protectedCalls = 0;
  global.fetch = async (url) => {
    if (url === "/api/v1/auth/refresh") {
      refreshCalls += 1;
      return response(200, { access_token: "unexpected-token" });
    }
    protectedCalls += 1;
    return oldRequest.promise;
  };

  const staleRequest = auth.api("/protected");
  auth.replaceSession("login-token");
  oldRequest.resolve(response(401, { message: "Unauthorized" }));

  await assert.rejects(staleRequest, /Unauthorized/);
  assert.equal(auth.state.accessToken, "login-token");
  assert.equal(protectedCalls, 1);
  assert.equal(refreshCalls, 0);
});

test("student data delayed past logout cannot render into the signed-out UI", async () => {
  const nodes = installDom();
  auth.replaceSession("student-token");
  auth.state.user = { global_role: "STUDENT" };
  nodes.get("#request-list").innerHTML = "current requests";
  nodes.get("#club-list").innerHTML = "current clubs";
  const delayed = deferred();
  global.fetch = async (url) => {
    const payloads = await delayed.promise;
    return response(200, payloads[url]);
  };

  const staleLoad = auth.loadStudent();
  auth.invalidateSession();
  delayed.resolve({
    "/api/v1/club-requests/mine": [{ proposed_name: "Old request" }],
    "/api/v1/clubs/mine": [{ name: "Old club" }],
  });
  await staleLoad;

  assert.equal(nodes.get("#request-list").innerHTML, "current requests");
  assert.equal(nodes.get("#club-list").innerHTML, "current clubs");
});

test("admin data from a previous account cannot render after account replacement", async () => {
  const nodes = installDom();
  auth.replaceSession("admin-token");
  auth.state.user = { global_role: "ADMIN" };
  nodes.get("#admin-list").innerHTML = "replacement account data";
  const delayed = deferred();
  global.fetch = async () => delayed.promise;

  const staleLoad = auth.loadAdmin();
  auth.replaceSession("replacement-token");
  delayed.resolve(response(200, [{ proposed_name: "Previous account request" }]));
  await staleLoad;

  assert.equal(nodes.get("#admin-list").innerHTML, "replacement account data");
});

test("a stale data-loading error cannot overwrite the replacement session message", async () => {
  const nodes = installDom();
  auth.replaceSession("student-token");
  auth.state.user = { global_role: "STUDENT" };
  nodes.get("#student-message").textContent = "replacement session message";
  const delayed = deferred();
  global.fetch = async () => delayed.promise;

  const staleLoad = auth.loadSessionData();
  auth.replaceSession("replacement-token");
  delayed.reject(new Error("old session failure"));
  await staleLoad;

  assert.equal(nodes.get("#student-message").textContent, "replacement session message");
});

test("a completed club submission cannot affect a replacement session", async () => {
  const nodes = installDom();
  auth.replaceSession("student-token");
  auth.state.user = { global_role: "STUDENT" };
  const mutation = deferred();
  let fetchCalls = 0;
  let resetCalls = 0;
  global.FormData = class {
    *[Symbol.iterator]() {
      yield ["proposed_name", "Previous session proposal"];
    }
  };
  global.fetch = async () => {
    fetchCalls += 1;
    return mutation.promise;
  };
  const form = {
    reset() {
      resetCalls += 1;
    },
  };

  const submission = auth.submitClubRequest({
    currentTarget: form,
    preventDefault() {},
  });
  auth.replaceSession("replacement-token");
  nodes.get("#student-message").textContent = "replacement session message";
  mutation.resolve(response(201, { id: 42 }));
  await submission;

  assert.equal(fetchCalls, 1);
  assert.equal(resetCalls, 0);
  assert.equal(nodes.get("#student-message").textContent, "replacement session message");
});

test("a failed admin decision cannot affect a replacement session", async () => {
  const nodes = installDom();
  auth.replaceSession("admin-token");
  auth.state.user = { global_role: "ADMIN" };
  const mutation = deferred();
  let fetchCalls = 0;
  global.fetch = async () => {
    fetchCalls += 1;
    return mutation.promise;
  };
  const button = {
    dataset: { action: "approve", id: "17" },
    disabled: false,
  };

  const decision = auth.reviewClubRequest({
    target: { closest: () => button },
  });
  await Promise.resolve();
  assert.equal(button.disabled, true);
  auth.replaceSession("replacement-token");
  nodes.get("#admin-message").textContent = "replacement session message";
  mutation.reject(new Error("previous session failure"));
  await decision;

  assert.equal(fetchCalls, 1);
  assert.equal(button.disabled, true);
  assert.equal(nodes.get("#admin-message").textContent, "replacement session message");
});

test("a completed membership application cannot affect a replacement session", async () => {
  const nodes = installDom();
  auth.replaceSession("student-token");
  auth.state.user = { global_role: "STUDENT" };
  const mutation = deferred();
  let disabled = false;
  global.FormData = class {
    get() {
      return "Learn backend";
    }
  };
  global.fetch = async () => mutation.promise;
  const form = {
    dataset: { clubId: "11" },
    querySelector() {
      return {
        set disabled(value) {
          disabled = value;
        },
      };
    },
  };

  const submission = auth.submitMembershipApplication({
    preventDefault() {},
    target: { closest: () => form },
  });
  auth.replaceSession("replacement-token");
  nodes.get("#student-message").textContent = "replacement session message";
  mutation.resolve(response(201, { id: 42 }));
  await submission;

  assert.equal(disabled, true);
  assert.equal(nodes.get("#student-message").textContent, "replacement session message");
});

test("a completed leave cannot affect a replacement session", async () => {
  const nodes = installDom();
  auth.replaceSession("student-token");
  auth.state.user = { global_role: "STUDENT" };
  const mutation = deferred();
  global.window = { confirm: () => true };
  global.fetch = async () => mutation.promise;
  const button = { dataset: { leaveMembership: "31" }, disabled: false };

  const leaving = auth.leaveClub({ target: { closest: () => button } });
  await Promise.resolve();
  auth.replaceSession("replacement-token");
  nodes.get("#student-message").textContent = "replacement session message";
  mutation.resolve(response(200, { status: "LEFT" }));
  await leaving;

  assert.equal(button.disabled, true);
  assert.equal(nodes.get("#student-message").textContent, "replacement session message");
  delete global.window;
});

test("password visibility remains accessible and focus preserving", () => {
  const nodes = installDom();
  const input = nodes.get("#login-password");
  const toggle = nodes.get("#password-toggle");

  auth.setPasswordVisibility(true);
  assert.equal(input.type, "text");
  assert.equal(toggle["aria-label"], "Ẩn mật khẩu");
  assert.equal(toggle["aria-pressed"], "true");
  assert.deepEqual(input.focusOptions, { preventScroll: true });

  auth.setPasswordVisibility(false);
  assert.equal(input.type, "password");
  assert.equal(toggle["aria-label"], "Hiện mật khẩu");
  assert.equal(toggle["aria-pressed"], "false");
});

function readAllFrontendJs(dir) {
  let combined = "";
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      combined += readAllFrontendJs(full);
    } else if (entry.name.endsWith(".js") && !entry.name.endsWith(".test.js")) {
      combined += fs.readFileSync(full, "utf8") + "\n";
    }
  }
  return combined;
}

test("authentication and club endpoint paths remain unchanged", () => {
  const source = readAllFrontendJs(__dirname);
  for (const endpoint of [
    "/api/v1/auth/login",
    "/api/v1/auth/register",
    "/api/v1/auth/logout",
    "/api/v1/auth/me",
    "/api/v1/auth/refresh",
    "/api/v1/club-requests",
    "/api/v1/club-requests/mine",
    "/api/v1/clubs/mine",
    "/api/v1/admin/club-requests/pending",
    "/api/v1/clubs",
    "/api/v1/membership-applications/mine",
    "/api/v1/memberships/mine",
    "/membership-applications/pending",
    "/api/v1/membership-applications/",
    "/api/v1/memberships/",
    "/api/v1/events",
    "/api/v1/event-registrations/mine",
    "/registrations/me",
  ])
    assert.match(source, new RegExp(endpoint.replaceAll("/", "\\/")));
});

test("events workspace escapes untrusted titles and renders registration controls", async () => {
  const nodes = installDom();
  global.document.createElement = () => ({
    _text: "",
    set textContent(value) {
      this._text = String(value);
    },
    get innerHTML() {
      return this._text
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");
    },
  });
  auth.replaceSession("valid-token");
  global.fetch = async (url) => {
    if (url.startsWith("/api/v1/events?")) {
      return response(200, {
        items: [
          {
            id: 7,
            club_id: 1,
            club_name: "Robotics <Club>",
            title: "<script>alert(1)</script>",
            visibility: "PUBLIC_STUDENTS",
            location: "Hall A",
            starts_at: "2026-12-01T10:00:00Z",
            capacity: 10,
            registration_count: 3,
          },
        ],
        total: 1,
        page: 1,
        page_size: 20,
      });
    }
    if (url.startsWith("/api/v1/event-registrations/mine")) {
      return response(200, { items: [], total: 0, page: 1, page_size: 20 });
    }
    return response(200, { items: [], total: 0, page: 1, page_size: 20 });
  };

  await auth.loadEventsWorkspace([], auth.state.generation);
  const eventsHtml = nodes.get("#events-list").innerHTML;
  assert.ok(!eventsHtml.includes("<script>alert(1)</script>"));
  assert.ok(eventsHtml.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(eventsHtml.includes('data-event-register="7"'));
});

test("events workspace uses backend is_registered flag and renders pagination", async () => {
  const nodes = installDom();
  global.document.createElement = () => ({
    _text: "",
    set textContent(value) {
      this._text = String(value);
    },
    get innerHTML() {
      return this._text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    },
  });
  auth.replaceSession("valid-token");
  global.fetch = async (url) => {
    if (url.startsWith("/api/v1/events?")) {
      return response(200, {
        items: [
          {
            id: 99,
            club_id: 1,
            club_name: "Robotics",
            title: "Deep Tech",
            visibility: "PUBLIC_STUDENTS",
            location: "Hall B",
            starts_at: "2026-12-01T10:00:00Z",
            capacity: 10,
            registration_count: 10,
            is_registered: true,
          },
        ],
        total: 25,
        page: 1,
        page_size: 20,
      });
    }
    return response(200, { items: [], total: 0, page: 1, page_size: 20 });
  };

  await auth.loadEventsWorkspace([], auth.state.generation);
  const eventsHtml = nodes.get("#events-list").innerHTML;
  assert.ok(eventsHtml.includes('data-event-cancel-reg="99"'));
  const paginationHtml = nodes.get("#events-pagination").innerHTML;
  assert.ok(paginationHtml.includes("Trang 1 / 2"));
});

test("edit event mode restricts PUBLISHED fields and sends PATCH payload", async () => {
  const nodes = installDom();
  const fields = {
    club_id: { value: "1", disabled: false },
    title: { value: "", disabled: false },
    location: { value: "", disabled: false },
    description: { value: "", disabled: false },
    visibility: { value: "PUBLIC_STUDENTS", disabled: false },
    capacity: { value: "10", disabled: false },
    starts_at: { value: "", disabled: false },
    ends_at: { value: "", disabled: false },
    registration_opens_at: { value: "", disabled: false },
    registration_closes_at: { value: "", disabled: false },
    cancellation_deadline_at: { value: "", disabled: false },
  };
  const form = nodes.get("#event-create-form");
  form.elements = fields;
  form.reset = () => {};

  auth.replaceSession("valid-token");
  auth.setEventFormMode({
    id: 12,
    club_id: 1,
    status: "PUBLISHED",
    title: "Published Talk",
    location: "Room 1",
    description: "Desc",
    visibility: "PUBLIC_STUDENTS",
    capacity: 15,
    starts_at: "2026-12-05T10:00:00Z",
    ends_at: "2026-12-05T12:00:00Z",
    registration_opens_at: "2026-12-01T10:00:00Z",
    registration_closes_at: "2026-12-04T10:00:00Z",
    cancellation_deadline_at: null,
  });

  assert.equal(fields.club_id.disabled, true);
  assert.equal(fields.visibility.disabled, true);
  assert.equal(fields.starts_at.disabled, true);
  assert.equal(fields.ends_at.disabled, true);
  assert.equal(fields.registration_opens_at.disabled, true);
  assert.equal(fields.title.disabled, false);
  assert.equal(fields.capacity.disabled, false);

  let capturedMethod = null;
  let capturedBody = null;
  global.FormData = class {
    get(key) {
      return fields[key]?.value ?? "";
    }
  };
  global.fetch = async (url, options = {}) => {
    if (url === "/api/v1/events/12") {
      capturedMethod = options.method;
      capturedBody = JSON.parse(options.body);
      return response(409, { message: "Event capacity cannot be reduced below active registrations" });
    }
    return response(200, {});
  };

  await auth.createClubEvent({ preventDefault() {}, currentTarget: form });
  assert.equal(capturedMethod, "PATCH");
  assert.equal("visibility" in capturedBody, false);
  assert.equal("starts_at" in capturedBody, false);
  assert.equal(
    nodes.get("#manager-events-message").textContent,
    "Event capacity cannot be reduced below active registrations",
  );
});

test("manager task board renders progress, members, and escapes task content", async () => {
  const nodes = installDom();
  global.document.createElement = () => ({
    _text: "",
    set textContent(value) {
      this._text = String(value);
    },
    get innerHTML() {
      return this._text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    },
  });
  auth.replaceSession("valid-token");
  global.fetch = async (url) => {
    if (url === "/api/v1/events/5/task-progress") {
      return response(200, {
        event_id: 5,
        total: 2,
        todo: 1,
        in_progress: 0,
        done: 1,
        completion_percentage: 50.0,
      });
    }
    if (url.startsWith("/api/v1/events/5/tasks?")) {
      return response(200, {
        items: [
          {
            id: 10,
            title: "<img src=x onerror=alert(1)>",
            description: "Stage setup",
            status: "TODO",
            assignee_membership_id: 202,
            assignee_name: "Bao Tran",
          },
        ],
        total: 1,
        page: 1,
        page_size: 20,
      });
    }
    if (url.startsWith("/api/v1/clubs/11/members?")) {
      return response(200, {
        items: [{ membership_id: 202, user_id: 4, full_name: "Bao Tran", role: "MEMBER" }],
        total: 1,
        page: 1,
        page_size: 100,
      });
    }
    return response(200, {});
  };

  await auth.loadManagerTaskBoard(5, 11, auth.state.generation);
  assert.ok(nodes.get("#manager-task-progress").textContent.includes("50%"));
  assert.ok(nodes.get("#task-assignee-select").innerHTML.includes('value="202"'));
  const tasksHtml = nodes.get("#manager-tasks-list").innerHTML;
  assert.ok(!tasksHtml.includes("<img src=x onerror=alert(1)>"));
  assert.ok(tasksHtml.includes("&lt;img src=x onerror=alert(1)&gt;"));
});

test("member my-tasks handles status update error without mock fallback", async () => {
  const nodes = installDom();
  auth.replaceSession("valid-token");
  global.document.querySelector = (selector) => {
    if (selector === 'select[data-my-task-select="10"]') return { value: "DONE" };
    return nodes.get(selector);
  };
  global.fetch = async (url, options = {}) => {
    if (url === "/api/v1/event-tasks/10/status" && options.method === "PATCH") {
      return response(403, { message: "You do not have permission to access or update this task" });
    }
    return response(200, { items: [], total: 0, page: 1, page_size: 20 });
  };

  const button = { dataset: { myTaskSave: "10" }, disabled: false };
  await auth.handleMyTaskAction({ target: { closest: () => button } });
  assert.equal(button.disabled, false);
  assert.equal(
    nodes.get("#my-tasks-message").textContent,
    "Bạn không có quyền thực hiện thao tác này.",
  );
});

test("manager task board loads all club member pages, deduplicates, and respects page_size <= 100", async () => {
  const nodes = installDom();
  global.document.createElement = () => ({
    _text: "",
    set textContent(value) {
      this._text = String(value);
    },
    get innerHTML() {
      return this._text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    },
  });
  auth.replaceSession("valid-token");

  const memberUrls = [];
  const pageOneItems = Array.from({ length: 100 }, (_, i) => ({
    membership_id: i + 1,
    user_id: i + 1,
    full_name: `Member ${i + 1}`,
    role: "MEMBER",
  }));
  const pageTwoItems = [
    // Duplicate of membership_id 100 plus two new members (101, 102) -> partial last page
    { membership_id: 100, user_id: 100, full_name: "Member 100", role: "MEMBER" },
    { membership_id: 101, user_id: 101, full_name: "Member 101", role: "MEMBER" },
    { membership_id: 102, user_id: 102, full_name: "Member 102", role: "MEMBER" },
  ];

  global.fetch = async (url) => {
    if (url === "/api/v1/events/5/task-progress") {
      return response(200, { event_id: 5, total: 0, todo: 0, in_progress: 0, done: 0, completion_percentage: 0 });
    }
    if (url.startsWith("/api/v1/events/5/tasks?")) {
      return response(200, { items: [], total: 0, page: 1, page_size: 20 });
    }
    if (url.startsWith("/api/v1/clubs/11/members?")) {
      memberUrls.push(url);
      if (url.includes("page=1&")) {
        return response(200, { items: pageOneItems, total: 102, page: 1, page_size: 100 });
      }
      if (url.includes("page=2&")) {
        return response(200, { items: pageTwoItems, total: 102, page: 2, page_size: 100 });
      }
      throw new Error(`Unexpected extra member page request: ${url}`);
    }
    return response(200, {});
  };

  await auth.loadManagerTaskBoard(5, 11, auth.state.generation);
  assert.deepEqual(memberUrls, [
    "/api/v1/clubs/11/members?page=1&page_size=100",
    "/api/v1/clubs/11/members?page=2&page_size=100",
  ]);
  const selectHtml = nodes.get("#task-assignee-select").innerHTML;
  assert.ok(selectHtml.includes('value="101"'));
  assert.ok(selectHtml.includes('value="102"'));
  assert.equal(selectHtml.match(/value="100"/g).length, 1);
});

test("manager task board reports error when a subsequent member page fails", async () => {
  const nodes = installDom();
  auth.replaceSession("valid-token");
  const pageOneItems = Array.from({ length: 100 }, (_, i) => ({
    membership_id: i + 1,
    user_id: i + 1,
    full_name: `Member ${i + 1}`,
    role: "MEMBER",
  }));

  global.fetch = async (url) => {
    if (url === "/api/v1/events/5/task-progress") {
      return response(200, { event_id: 5, total: 0, todo: 0, in_progress: 0, done: 0, completion_percentage: 0 });
    }
    if (url.startsWith("/api/v1/events/5/tasks?")) {
      return response(200, { items: [], total: 0, page: 1, page_size: 20 });
    }
    if (url === "/api/v1/clubs/11/members?page=1&page_size=100") {
      return response(200, { items: pageOneItems, total: 150, page: 1, page_size: 100 });
    }
    if (url === "/api/v1/clubs/11/members?page=2&page_size=100") {
      return response(500, { message: "Member directory unavailable" });
    }
    return response(200, {});
  };

  await auth.loadManagerTaskBoard(5, 11, auth.state.generation);
  assert.equal(nodes.get("#manager-tasks-message").textContent, "Member directory unavailable");
  assert.equal(nodes.get("#task-assignee-select").innerHTML, undefined);
});

test("handleManagerEventAction aborts without club_id=1 fallback when event is missing", async () => {
  const nodes = installDom();
  auth.replaceSession("valid-token");
  const requestedUrls = [];
  global.fetch = async (url) => {
    requestedUrls.push(url);
    return response(200, {});
  };

  const tasksBtn = { dataset: { mgrEventTasks: "999" } };
  await auth.handleManagerEventAction({
    target: { closest: (selector) => (selector === "button[data-mgr-event-tasks]" ? tasksBtn : null) },
  });

  assert.deepEqual(requestedUrls, []);
  assert.equal(
    nodes.get("#manager-events-message").textContent,
    auth.VI.manager.missingEventDetails,
  );
});

test("handleManagerEventAction loads task board with real club_id when event exists", async () => {
  const nodes = installDom();
  auth.replaceSession("valid-token");
  auth.eventsUiState.managedEventsById.set(55, { id: 55, club_id: 17, title: "AI Hack" });
  const requestedUrls = [];
  global.fetch = async (url) => {
    requestedUrls.push(url);
    if (url === "/api/v1/events/55/task-progress") {
      return response(200, { event_id: 55, total: 0, todo: 0, in_progress: 0, done: 0, completion_percentage: 0 });
    }
    return response(200, { items: [], total: 0, page: 1, page_size: 20 });
  };

  const tasksBtn = { dataset: { mgrEventTasks: "55" } };
  await auth.handleManagerEventAction({
    target: { closest: (selector) => (selector === "button[data-mgr-event-tasks]" ? tasksBtn : null) },
  });

  assert.ok(requestedUrls.includes("/api/v1/clubs/17/members?page=1&page_size=100"));
  assert.ok(!requestedUrls.some((u) => u.includes("/clubs/1/members")));
  assert.equal(nodes.get("#manager-tasks-event-title").textContent, "Bảng công việc — AI Hack");
});

test("submitAiChat sends prompt to /api/v1/ai/chat and escapes reply HTML", async () => {
  const nodes = installDom();
  global.document.createElement = () => ({
    _text: "",
    set textContent(value) {
      this._text = String(value);
    },
    get innerHTML() {
      return this._text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    },
  });
  auth.replaceSession("valid-token");
  auth.aiUiState.conversationId = null;
  auth.aiUiState.messages = [];
  nodes.get("#ai-chat-input").value = "What are my tasks?";
  global.fetch = async (url, options) => {
    assert.equal(url, "/api/v1/ai/chat");
    assert.equal(options.method, "POST");
    return response(200, {
      conversation_id: 9,
      turn_id: 1,
      message_id: 2,
      provider: "mock",
      model: "mock-scms-v1",
      reply: "Tasks <script>alert(1)</script>",
      tool_calls: [{ tool_name: "get_my_tasks", status: "SUCCEEDED", duration_ms: 2 }],
    });
  };

  await auth.submitAiChat({ preventDefault() {} });
  assert.equal(auth.aiUiState.conversationId, 9);
  assert.equal(nodes.get("#ai-chat-input").value, "");
  assert.ok(!nodes.get("#ai-chat-history").innerHTML.includes("<script>"));
  assert.ok(nodes.get("#ai-chat-history").innerHTML.includes("&lt;script&gt;"));
});

test("submitAiChat surfaces backend error without falling back to mock", async () => {
  const nodes = installDom();
  auth.replaceSession("valid-token");
  auth.aiUiState.conversationId = null;
  auth.aiUiState.messages = [];
  nodes.get("#ai-chat-input").value = "What events are coming up?";
  global.fetch = async () => response(503, { message: "AI service is currently unavailable" });

  await auth.submitAiChat({ preventDefault() {} });
  assert.equal(nodes.get("#ai-chat-message").textContent, "AI service is currently unavailable");
  assert.equal(auth.aiUiState.messages.length, 0);
});

test("submitAiChat keeps key on network error, generic HTTP 500/502(non-JSON)/503, and AI_TURN_IN_PROGRESS; rotates only on terminal outcomes", async () => {
  const nodes = installDom();
  auth.replaceSession("valid-token");
  auth.aiUiState.conversationId = 12;
  nodes.get("#ai-chat-input").value = "Retry question";
  const sentPayloads = [];
  let step = 0;
  global.fetch = async (_url, options) => {
    step += 1;
    sentPayloads.push(JSON.parse(options.body));
    if (step === 1) throw new TypeError("NetworkError when attempting to fetch resource");
    if (step === 2) return response(500, { message: "Internal Server Error" });
    if (step === 3) {
      return {
        ok: false,
        status: 502,
        json: async () => {
          throw new SyntaxError("Unexpected token < in JSON");
        },
      };
    }
    if (step === 4) return response(503, { message: "Bad Gateway / Upstream Unavailable" });
    if (step === 5) {
      return response(409, {
        error_code: "AI_TURN_IN_PROGRESS",
        message: "AI turn is already in progress for this request key",
      });
    }
    if (step === 6) {
      return response(503, {
        error_code: "AI_TURN_OUTCOME_UNCONFIRMED",
        message: "AI turn outcome could not be confirmed; retry safely with the same request key",
      });
    }
    if (step === 7) {
      return response(503, {
        error_code: "AI_PROVIDER_UNAVAILABLE",
        message: "AI service is currently unavailable",
      });
    }
    if (step === 8) {
      return response(409, {
        error_code: "AI_IDEMPOTENCY_KEY_REUSED",
        message: "Idempotency key reused with a different request payload",
      });
    }
    return response(200, {
      conversation_id: 12,
      turn_id: 2,
      message_id: 3,
      provider: "mock",
      model: "mock-scms-v1",
      reply: "Recovered",
      tool_calls: [],
    });
  };

  // 1..6: Network error, generic 500, non-JSON 502, generic 503, AI_TURN_IN_PROGRESS, AI_TURN_OUTCOME_UNCONFIRMED -> keep key/msg/convId
  for (let i = 0; i < 7; i += 1) {
    await auth.submitAiChat({ preventDefault() {} });
  }
  const initialKey = sentPayloads[0].client_request_key;
  assert.ok(initialKey);
  for (let i = 1; i < 7; i += 1) {
    assert.equal(sentPayloads[i].client_request_key, initialKey);
    assert.equal(sentPayloads[i].message, "Retry question");
    assert.equal(sentPayloads[i].conversation_id, 12);
  }
  // After step 7 (AI_PROVIDER_UNAVAILABLE terminal failure), pendingKey is cleared
  assert.equal(auth.aiUiState.pendingKey, null);

  // 8: Explicit retry gets a new key; AI_IDEMPOTENCY_KEY_REUSED clears key without reusing old key
  await auth.submitAiChat({ preventDefault() {} });
  assert.notEqual(sentPayloads[7].client_request_key, initialKey);
  assert.equal(auth.aiUiState.pendingKey, null);
  assert.equal(
    nodes.get("#ai-chat-message").textContent,
    auth.VI.errorCodes.AI_IDEMPOTENCY_KEY_REUSED,
  );

  // 9: Success gets a fresh key and clears pending state
  await auth.submitAiChat({ preventDefault() {} });
  assert.notEqual(sentPayloads[8].client_request_key, sentPayloads[7].client_request_key);
  assert.equal(auth.aiUiState.pendingKey, null);
});

test("invalidateSession resets AI state and blocks delayed AI response from old session", async () => {
  const nodes = installDom();
  auth.replaceSession("user-a-token");
  auth.aiUiState.conversationId = 77;
  auth.aiUiState.messages = [{ role: "USER", content: "Secret A", toolCalls: [] }];
  nodes.get("#ai-chat-input").value = "Pending A";
  const delayed = deferred();
  global.fetch = async () => delayed.promise;

  const pendingSubmit = auth.submitAiChat({ preventDefault() {} });
  auth.invalidateSession();
  assert.equal(auth.aiUiState.conversationId, null);
  assert.equal(auth.aiUiState.messages.length, 0);
  assert.equal(nodes.get("#ai-chat-input").value, "");
  assert.ok(nodes.get("#ai-chat-history").innerHTML.includes(auth.VI.ai.emptyHistory));

  auth.replaceSession("user-b-token");
  delayed.resolve(
    response(200, {
      conversation_id: 77,
      turn_id: 5,
      message_id: 6,
      provider: "mock",
      model: "mock-scms-v1",
      reply: "Leaked A reply",
      tool_calls: [],
    }),
  );
  await pendingSubmit;
  assert.equal(auth.aiUiState.conversationId, null);
  assert.equal(auth.aiUiState.messages.length, 0);
});

test("Vietnamese localization maps statuses, roles, visibility, tools, and error codes without altering raw enum keys", () => {
  assert.equal(auth.translateStatus("PENDING"), "Chờ xử lý");
  assert.equal(auth.translateStatus("APPROVED"), "Đã phê duyệt");
  assert.equal(auth.translateStatus("REJECTED"), "Đã từ chối");
  assert.equal(auth.translateStatus("ACTIVE"), "Đang hoạt động");
  assert.equal(auth.translateStatus("DRAFT"), "Bản nháp");
  assert.equal(auth.translateStatus("PUBLISHED"), "Đã công bố");
  assert.equal(auth.translateStatus("CANCELLED"), "Đã hủy");
  assert.equal(auth.translateStatus("TODO"), "Cần làm");
  assert.equal(auth.translateStatus("IN_PROGRESS"), "Đang làm");
  assert.equal(auth.translateStatus("DONE"), "Đã hoàn thành");

  assert.equal(auth.translateRole("ADMIN"), "Quản trị hệ thống");
  assert.equal(auth.translateRole("MANAGER"), "Quản lý câu lạc bộ");
  assert.equal(auth.translateRole("MEMBER"), "Thành viên");
  assert.equal(auth.translateVisibility("PUBLIC_STUDENTS"), "Công khai");
  assert.equal(auth.translateVisibility("CLUB_MEMBERS_ONLY"), "Nội bộ câu lạc bộ");
  assert.equal(auth.translateToolName("get_my_tasks"), "Tra cứu công việc của tôi");

  const err = new Error("Timeout");
  err.errorCode = "AI_PROVIDER_TIMEOUT";
  assert.match(auth.translateApiError(err), /quá thời gian/);
});

test("formatDateTime uses vi-VN 24-hour format", () => {
  const formatted = auth.formatDateTime("2026-11-28T14:05:00Z");
  assert.match(formatted, /\d{2}\/\d{2}\/2026/);
  assert.doesNotMatch(formatted, /AM|PM/i);
});

test("frontend modules do not use native window.alert, window.confirm, or window.prompt", () => {
  const source = readAllFrontendJs(__dirname);
  assert.doesNotMatch(source, /\bwindow\.(alert|confirm|prompt)\b/);
});

test("renderDiscovery filters clubs by search query and escapes club content", () => {
  const nodes = installDom();
  global.document.createElement = () => ({
    _text: "",
    set textContent(value) {
      this._text = String(value);
    },
    get innerHTML() {
      return this._text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    },
  });
  auth.state.clubSearchQuery = "robot";
  auth.renderDiscovery(
    [
      { id: 1, name: "Robotics Collective", category: "Công nghệ", description: "Robot & AI" },
      { id: 2, name: "Green Campus", category: "Cộng đồng", description: "Môi trường" },
    ],
    [],
    [],
  );
  const html = nodes.get("#discovery-list").innerHTML;
  assert.ok(html.includes("Robotics Collective"));
  assert.ok(!html.includes("Green Campus"));
});

test("logout aborts when confirmation modal is cancelled", async () => {
  const nodes = installDom();
  const backdrop = {
    classList: { add() {}, remove() {} },
    addEventListener() {},
    removeEventListener() {},
  };
  const cancelBtn = {
    textContent: "",
    className: "",
    focus() {},
    addEventListener(evt, fn) {
      if (evt === "click") this._onClick = fn;
    },
    removeEventListener() {},
  };
  const confirmBtn = {
    textContent: "",
    className: "",
    focus() {},
    addEventListener() {},
    removeEventListener() {},
  };
  const modalNodes = new Map([
    ["#scms-modal-backdrop", backdrop],
    ["#scms-modal-title", { textContent: "" }],
    ["#scms-modal-body", { textContent: "" }],
    ["#scms-modal-confirm", confirmBtn],
    ["#scms-modal-cancel", cancelBtn],
  ]);
  const origQuery = global.document.querySelector;
  global.document.querySelector = (s) => modalNodes.get(s) || origQuery(s);
  global.document.addEventListener = () => {};
  global.document.removeEventListener = () => {};

  auth.replaceSession("active-token");
  let fetchCalled = false;
  global.fetch = async () => {
    fetchCalled = true;
    return response(204);
  };

  const pendingLogout = auth.logout();
  cancelBtn._onClick();
  await pendingLogout;

  assert.equal(fetchCalled, false);
  assert.equal(auth.state.accessToken, "active-token");
});
