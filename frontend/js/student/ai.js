import { api } from "../core/api-client.js";
import { aiUiState, resetAiStateOnly, state } from "../core/state.js";
import {
  VI,
  formatDateTime,
  parseUtcDate,
  translateApiError,
  translateStatus,
  translateToolName,
} from "../locales/vi.js";
import { $, escapeHtml, message } from "../shared/dom.js";
import { openActionModal } from "../shared/modal.js";
import { showToast } from "../shared/toast.js";

const TERMINAL_AI_ERROR_CODES = new Set([
  "AI_PROVIDER_TIMEOUT",
  "AI_PROVIDER_UNAVAILABLE",
  "AI_TOOL_BUDGET_EXCEEDED",
  "AI_TOOL_VALIDATION_ERROR",
  "AI_IDEMPOTENCY_KEY_REUSED",
]);

function generateClientRequestKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = Math.floor(Math.random() * 16);
    const v = ch === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function formatInlineText(text) {
  return escapeHtml(text).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

function formatMessageTime(iso) {
  const date = parseUtcDate(iso);
  if (!date) return "";
  return new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
}

function formatMessageDateKey(iso) {
  const date = parseUtcDate(iso);
  if (!date) return "";
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
}

function formatMessageDateLabel(iso) {
  const date = parseUtcDate(iso);
  if (!date) return "";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
}

function formatAssistantReplyHtml(content) {
  const lines = String(content || "").split(/\r?\n/);
  const parts = [];
  let listItems = [];

  const flushList = () => {
    if (listItems.length) {
      parts.push(`<ul class="ai-answer-list">${listItems.join("")}</ul>`);
      listItems = [];
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      continue;
    }
    if (trimmed.startsWith("- ")) {
      listItems.push(`<li>${formatInlineText(trimmed.slice(2))}</li>`);
    } else {
      flushList();
      parts.push(`<p>${formatInlineText(trimmed)}</p>`);
    }
  }
  flushList();
  return `<div class="ai-answer-rich">${parts.join("")}</div>`;
}

export function renderAiChatHistory(isTyping = false) {
  const container = $("#ai-chat-history");
  if (!container) return;
  if (!aiUiState.messages.length && !isTyping) {
    const suggestionsHtml = (VI.ai.suggestions || [])
      .map(
        (prompt) =>
          `<button type="button" class="secondary" data-ai-suggestion="${escapeHtml(prompt)}">${escapeHtml(prompt)}</button>`,
      )
      .join("");
    container.innerHTML = `<div class="ai-welcome-card">
      <h3>Xin chào! Trợ lý SCMS sẵn sàng hỗ trợ bạn</h3>
      <p>${escapeHtml(VI.ai.emptyHistory)} Chọn nhanh một câu hỏi gợi ý bên dưới hoặc nhập câu hỏi của bạn.</p>
      <div class="ai-prompt-grid">${suggestionsHtml}</div>
    </div>`;
    return;
  }
  let lastDateKey = "";
  const renderedMessages = aiUiState.messages
    .map((entry, index) => {
      const dateKey = formatMessageDateKey(entry.createdAt);
      let dateDividerHtml = "";
      if (dateKey && dateKey !== lastDateKey) {
        lastDateKey = dateKey;
        const label = formatMessageDateLabel(entry.createdAt);
        if (label) {
          dateDividerHtml = `<div class="ai-date-divider"><span>${escapeHtml(label)}</span></div>`;
        }
      }
      const timeText = formatMessageTime(entry.createdAt);
      const footerHtml = timeText
        ? `<div class="ai-msg-footer"><span class="ai-msg-time">${escapeHtml(timeText)}</span></div>`
        : "";
      if (entry.role === "USER") {
        return `${dateDividerHtml}<div class="ai-msg-row user">
          <div class="ai-bubble-user">
            <span class="ai-msg-author">${escapeHtml(VI.ai.roleUser)}</span>
            <p>${escapeHtml(entry.content)}</p>
            ${footerHtml}
          </div>
        </div>`;
      }
      const tools =
        entry.toolCalls && entry.toolCalls.length
          ? `<p class="meta">${escapeHtml(VI.ai.toolsPrefix)} ${entry.toolCalls
              .map((t) =>
                escapeHtml(`${translateToolName(t.tool_name)} (${translateStatus(t.status)})`),
              )
              .join(", ")}</p>`
          : "";
      const copyIcon = `<svg class="ai-copy-icon" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="9" y="9" width="11" height="11" rx="2" />
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
      </svg>`;
      return `${dateDividerHtml}<div class="ai-msg-row assistant">
        <article class="ai-card-assistant">
          <div class="card-heading">
            <span class="ai-msg-author">${escapeHtml(VI.ai.roleAssistant)}</span>
            <div class="ai-msg-meta-actions">
              <button type="button" class="ai-copy-btn" data-ai-copy="${index}" aria-label="Sao chép" title="Sao chép">${copyIcon}</button>
            </div>
          </div>
          ${formatAssistantReplyHtml(entry.content)}
          ${tools}
          ${footerHtml}
        </article>
      </div>`;
    })
    .join("");
  const typingHtml = isTyping
    ? `<div class="ai-msg-row assistant">
        <article class="ai-card-assistant">
          <div class="card-heading">
            <span class="ai-msg-author">${escapeHtml(VI.ai.roleAssistant)}</span>
          </div>
          <div class="ai-typing-row">
            <span class="ai-spinner" aria-hidden="true"></span>
            <span>${escapeHtml(VI.ai.asking)}</span>
          </div>
        </article>
      </div>`
    : "";
  container.innerHTML = renderedMessages + typingHtml;
  if (typeof container.scrollHeight === "number") {
    container.scrollTop = container.scrollHeight;
  }
}

export async function handleAiHistoryClick(event) {
  const suggestionBtn = event.target.closest("button[data-ai-suggestion]");
  if (suggestionBtn) {
    const input = $("#ai-chat-input");
    const form = $("#ai-chat-form");
    if (input) {
      input.value = suggestionBtn.dataset.aiSuggestion || "";
      if (form && typeof form.requestSubmit === "function") {
        form.requestSubmit();
      } else {
        input.focus();
      }
    }
    return;
  }
  const copyBtn = event.target.closest("button[data-ai-copy]");
  if (!copyBtn) return;
  const entry = aiUiState.messages[Number(copyBtn.dataset.aiCopy)];
  if (!entry || !entry.content) return;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(entry.content);
      showToast("Đã sao chép nội dung trả lời.", "success");
    }
  } catch {
    showToast("Không thể sao chép nội dung.", "error");
  }
}

export function renderAiConversationsList() {
  const listNode = $("#ai-conversations-list");
  if (!listNode) return;
  if (!aiUiState.conversations.length) {
    listNode.innerHTML = `<p class="empty">${escapeHtml(VI.ai.noConversations)}</p>`;
    return;
  }
  listNode.innerHTML = aiUiState.conversations
    .map((conv) => {
      const active = conv.id === aiUiState.conversationId ? "active" : "";
      const title = conv.title || `Hội thoại #${conv.id}`;
      return `<div class="ai-conv-row ${active}">
        <button type="button" class="ai-conv-item ${active}" data-ai-conv-id="${conv.id}">
          <div>${escapeHtml(title)}</div>
          <div class="meta">${escapeHtml(formatDateTime(conv.updated_at))}</div>
        </button>
        <button
          type="button"
          class="ai-conv-menu-btn"
          data-ai-conv-menu="${conv.id}"
          aria-haspopup="menu"
          aria-expanded="false"
          aria-label="Tùy chọn hội thoại ${escapeHtml(title)}"
          title="Tùy chọn"
        >
          ⋯
        </button>
        <div class="ai-conv-menu hidden" data-ai-conv-menu-panel="${conv.id}" role="menu">
          <button
            type="button"
            class="ai-conv-menu-delete"
            data-ai-conv-delete="${conv.id}"
            data-ai-conv-title="${escapeHtml(title)}"
            role="menuitem"
          >
            Xóa đoạn chat
          </button>
        </div>
      </div>`;
    })
    .join("");
}

export async function deleteAiConversation(
  conversationId,
  title = "",
  generation = state.generation,
) {
  const confirmed = await openActionModal({
    title: "Xóa lịch sử hội thoại",
    body: `Bạn có chắc muốn xóa đoạn chat "${title || `#${conversationId}`}"?`,
    confirmLabel: "Xóa hội thoại",
    danger: true,
  });
  if (!confirmed || state.generation !== generation) return;
  try {
    await api(`/api/v1/ai/conversations/${conversationId}`, { method: "DELETE" });
    if (state.generation !== generation) return;
    if (aiUiState.conversationId === conversationId) {
      startNewAiConversation();
    }
    await loadAiConversations(generation);
    showToast("Đã xóa cuộc hội thoại.", "success");
  } catch (error) {
    if (state.generation !== generation) return;
    showToast(translateApiError(error), "error");
  }
}

export function resetAiUiDom() {
  resetAiStateOnly();
  if (typeof document !== "undefined") {
    renderAiChatHistory();
    renderAiConversationsList();
    const input = $("#ai-chat-input");
    if (input) input.value = "";
    const submitBtn = $("#ai-chat-submit");
    if (submitBtn) submitBtn.disabled = false;
    const msgNode = $("#ai-chat-message");
    if (msgNode) message(msgNode, "");
  }
}

export async function loadAiConversations(generation = state.generation) {
  const listNode = $("#ai-conversations-list");
  if (!listNode) return;
  try {
    const data = await api(`/api/v1/ai/conversations?page=${aiUiState.conversationsPage}&page_size=20`);
    if (state.generation !== generation) return;
    aiUiState.conversations = data.items || [];
    renderAiConversationsList();
  } catch (error) {
    if (state.generation === generation) {
      listNode.innerHTML = `<p class="error">${escapeHtml(translateApiError(error))}</p>`;
    }
  }
}

export async function openAiConversation(conversationId, generation = state.generation) {
  const msgNode = $("#ai-chat-message");
  if (msgNode) message(msgNode, VI.ai.loadingConversationDetail);
  try {
    const detail = await api(`/api/v1/ai/conversations/${conversationId}`);
    if (state.generation !== generation) return;
    aiUiState.conversationId = detail.id;
    aiUiState.messages = (detail.messages || [])
      .filter((item) => item.content)
      .map((item) => ({
        role: item.role,
        content: item.content,
        provider: null,
        toolCalls: [],
        createdAt: item.created_at,
      }));
    renderAiChatHistory();
    renderAiConversationsList();
    if (msgNode) message(msgNode, "");
  } catch (error) {
    if (state.generation === generation && msgNode) {
      message(msgNode, translateApiError(error), "error");
    }
  }
}

export function startNewAiConversation() {
  aiUiState.conversationId = null;
  aiUiState.messages = [];
  aiUiState.pendingKey = null;
  aiUiState.pendingMessage = null;
  aiUiState.pendingConversationId = null;
  renderAiChatHistory();
  renderAiConversationsList();
  message($("#ai-chat-message"), "");
  $("#ai-chat-input")?.focus();
}

export async function submitAiChat(event) {
  event.preventDefault();
  const generation = state.generation;
  const input = $("#ai-chat-input");
  const submitBtn = $("#ai-chat-submit");
  const msgNode = $("#ai-chat-message");
  const rawMessage = input?.value?.trim() || "";
  if (!rawMessage) {
    if (msgNode) message(msgNode, VI.ai.emptyPromptError, "error");
    return;
  }
  if (
    aiUiState.pendingKey === null ||
    aiUiState.pendingMessage !== rawMessage ||
    aiUiState.pendingConversationId !== aiUiState.conversationId
  ) {
    aiUiState.pendingKey = generateClientRequestKey();
    aiUiState.pendingMessage = rawMessage;
    aiUiState.pendingConversationId = aiUiState.conversationId;
  }
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  aiUiState.abortController = controller;
  if (submitBtn) submitBtn.disabled = true;
  if (msgNode) message(msgNode, "");
  aiUiState.messages.push({
    role: "USER",
    content: rawMessage,
    toolCalls: [],
    createdAt: new Date().toISOString(),
  });
  if (input) input.value = "";
  renderAiChatHistory(true);
  try {
    const result = await api("/api/v1/ai/chat", {
      method: "POST",
      signal: controller?.signal,
      body: JSON.stringify({
        message: rawMessage,
        conversation_id: aiUiState.conversationId,
        client_request_key: aiUiState.pendingKey,
      }),
    });
    if (state.generation !== generation) return;
    aiUiState.conversationId = result.conversation_id;
    aiUiState.pendingKey = null;
    aiUiState.pendingMessage = null;
    aiUiState.pendingConversationId = null;
    aiUiState.messages.push({
      role: "ASSISTANT",
      content: result.reply,
      provider: result.provider,
      model: result.model,
      toolCalls: result.tool_calls || [],
      createdAt: new Date().toISOString(),
    });
    renderAiChatHistory(false);
    if (msgNode) message(msgNode, "");
    await loadAiConversations(generation);
  } catch (error) {
    if (state.generation !== generation || error?.name === "AbortError") return;
    aiUiState.messages.pop();
    if (input && !input.value) input.value = rawMessage;
    renderAiChatHistory(false);
    if (error?.errorCode && TERMINAL_AI_ERROR_CODES.has(error.errorCode)) {
      aiUiState.pendingKey = null;
      aiUiState.pendingMessage = null;
      aiUiState.pendingConversationId = null;
    }
    if (msgNode) message(msgNode, translateApiError(error), "error");
  } finally {
    if (state.generation === generation) {
      if (aiUiState.abortController === controller) aiUiState.abortController = null;
      if (submitBtn) submitBtn.disabled = false;
    }
  }
}
