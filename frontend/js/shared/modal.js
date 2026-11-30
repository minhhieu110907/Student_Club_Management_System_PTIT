import { VI } from "../locales/vi.js";
import { $ } from "./dom.js";

/**
 * Accessible confirmation or reason-prompt modal replacing native browser dialogs.
 * Falls back gracefully in headless Node unit tests where modal DOM is absent.
 */
export function openActionModal({
  title,
  body,
  confirmLabel = VI.common.confirm,
  cancelLabel = VI.common.cancel,
  danger = false,
  requireInput = false,
  inputLabel = "",
  inputPlaceholder = "",
  inputRequiredMessage = VI.manager.rejectReasonRequired,
}) {
  const backdrop = $("#scms-modal-backdrop");
  const titleNode = $("#scms-modal-title");
  const bodyNode = $("#scms-modal-body");
  const inputWrap = $("#scms-modal-input-wrap");
  const inputLabelText = $("#scms-modal-input-label");
  const inputField = $("#scms-modal-input");
  const errorNode = $("#scms-modal-error");
  const confirmBtn = $("#scms-modal-confirm");
  const cancelBtn = $("#scms-modal-cancel");

  if (!backdrop || !confirmBtn || !cancelBtn) {
    return Promise.resolve(requireInput ? "" : true);
  }

  const previousFocus = typeof document !== "undefined" ? document.activeElement : null;
  titleNode.textContent = title;
  bodyNode.textContent = body;
  confirmBtn.textContent = confirmLabel;
  cancelBtn.textContent = cancelLabel;
  confirmBtn.className = danger ? "danger" : "primary-action";

  if (errorNode) {
    errorNode.textContent = "";
    errorNode.classList.add("hidden");
  }

  if (requireInput && inputWrap && inputField) {
    inputWrap.classList.remove("hidden");
    inputLabelText.textContent = inputLabel;
    inputField.placeholder = inputPlaceholder;
    inputField.value = "";
  } else if (inputWrap) {
    inputWrap.classList.add("hidden");
  }

  backdrop.classList.remove("hidden");
  if (requireInput && inputField) {
    inputField.focus();
  } else {
    confirmBtn.focus();
  }

  return new Promise((resolve) => {
    const cleanup = () => {
      backdrop.classList.add("hidden");
      confirmBtn.removeEventListener("click", onConfirm);
      cancelBtn.removeEventListener("click", onCancel);
      backdrop.removeEventListener("click", onBackdropClick);
      document.removeEventListener("keydown", onKeyDown);
      if (previousFocus && typeof previousFocus.focus === "function") {
        previousFocus.focus();
      }
    };

    const onConfirm = () => {
      if (requireInput && inputField) {
        const value = inputField.value.trim();
        if (!value) {
          if (errorNode) {
            errorNode.textContent = inputRequiredMessage;
            errorNode.classList.remove("hidden");
          }
          inputField.focus();
          return;
        }
        cleanup();
        resolve(value);
        return;
      }
      cleanup();
      resolve(true);
    };

    const onCancel = () => {
      cleanup();
      resolve(requireInput ? null : false);
    };

    const onBackdropClick = (event) => {
      if (event.target === backdrop) onCancel();
    };

    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
      }
    };

    confirmBtn.addEventListener("click", onConfirm);
    cancelBtn.addEventListener("click", onCancel);
    backdrop.addEventListener("click", onBackdropClick);
    document.addEventListener("keydown", onKeyDown);
  });
}

export function openDetailModal(title, bodyHtml) {
  const backdrop = $("#scms-detail-backdrop");
  const titleNode = $("#scms-detail-title");
  const bodyNode = $("#scms-detail-body");
  const closeBtn = $("#scms-detail-close");
  if (!backdrop || !titleNode || !bodyNode || !closeBtn) {
    return false;
  }

  const previousFocus = typeof document !== "undefined" ? document.activeElement : null;
  titleNode.textContent = title;
  bodyNode.innerHTML = bodyHtml;
  backdrop.classList.remove("hidden");
  closeBtn.focus();

  const cleanup = () => {
    backdrop.classList.add("hidden");
    closeBtn.removeEventListener("click", cleanup);
    backdrop.removeEventListener("click", onBackdropClick);
    document.removeEventListener("keydown", onKeyDown);
    if (previousFocus && typeof previousFocus.focus === "function") {
      previousFocus.focus();
    }
  };

  const onBackdropClick = (event) => {
    if (event.target === backdrop) cleanup();
  };

  const onKeyDown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      cleanup();
    }
  };

  closeBtn.addEventListener("click", cleanup);
  backdrop.addEventListener("click", onBackdropClick);
  document.addEventListener("keydown", onKeyDown);
  return true;
}
