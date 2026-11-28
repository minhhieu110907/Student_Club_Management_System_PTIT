import { api } from "../core/api-client.js";
import { aiUiState, resetAiStateOnly, state } from "../core/state.js";
import {
  VI,
  formatDateTime,
  translateApiError,
  translateStatus,
  translateToolName,
} from "../locales/vi.js";
import { $, escapeHtml, message } from "../shared/dom.js";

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

export function renderAiChatHistory() {
  const container = $("#ai-chat-history");
  if (!container) return;
  if (!aiUiState.messages.length) {
    container.innerHTML = `<p class="empty">${escapeHtml(VI.ai.emptyHistory)}</p>`;
    return;
  }
  container.innerHTML = aiUiState.messages
    .map((entry) => {
      const tools =
        entry.toolCalls && entry.toolCalls.length
          ? `<p class="meta">${escapeHtml(VI.ai.toolsPrefix)} ${entry.toolCalls
              .map((t) => escapeHtml(`${translateToolName(t.tool_name)} (${translateStatus(t.status)})`))
              .join(", ")}</p>`
          : "";
      const providerBadge = entry.provider
        ? `<span class="badge neutral">${escapeHtml(VI.aiProviders[entry.provider] || entry.provider)}</span>`
        : "";
      return `<article class="card">
        <div class="card-heading">
          <strong>${escapeHtml(entry.role === "USER" ? VI.ai.roleUser : VI.ai.roleAssistant)}</strong>
          ${providerBadge}
        </div>
        <p>${escapeHtml(entry.content)}</p>
        ${tools}
      </article>`;
    })
    .join("");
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
      return `<button type="button" class="ai-conv-item ${active}" data-ai-conv-id="${conv.id}">
        <div>${escapeHtml(title)}</div>
        <div class="meta">${escapeHtml(formatDateTime(conv.updated_at))}</div>
      </button>`;
    })
    .join("");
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
  if (msgNode) message(msgNode, VI.ai.asking);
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
    aiUiState.messages.push(
      { role: "USER", content: rawMessage, toolCalls: [] },
      {
        role: "ASSISTANT",
        content: result.reply,
        provider: result.provider,
        toolCalls: result.tool_calls || [],
      },
    );
    if (input) input.value = "";
    renderAiChatHistory();
    if (msgNode) message(msgNode, "");
    await loadAiConversations(generation);
  } catch (error) {
    if (state.generation !== generation || error?.name === "AbortError") return;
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
