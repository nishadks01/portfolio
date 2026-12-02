"use client";

import { ChangeEvent, FormEvent, useRef, useState } from "react";
import {
  Check,
  FileText,
  Image as ImageIcon,
  Music2,
  Paperclip,
  Send,
  ShieldCheck,
  Sparkles,
  Video,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  addAssistantMessage,
  clearAssistantHistory,
  setAssistantMode,
  setAssistantPending,
  type AssistantMode,
} from "@/lib/store/assistant-slice";
import { useAppDispatch, useAppSelector } from "@/lib/store/provider";

const maxAttachmentCount = 5;
const maxAttachmentFileSize = 10 * 1024 * 1024;
const maxAttachmentTotalSize = 12 * 1024 * 1024;
const allowedAttachmentTypes = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "image/jpeg",
  "image/png",
  "image/webp",
  "audio/mpeg",
  "audio/wav",
  "audio/ogg",
  "audio/aac",
  "audio/flac",
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);
const attachmentTypesByExtension: Record<string, string> = {
  aac: "audio/aac",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  flac: "audio/flac",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  mp3: "audio/mpeg",
  mp4: "video/mp4",
  ogg: "audio/ogg",
  pdf: "application/pdf",
  png: "image/png",
  txt: "text/plain",
  wav: "audio/wav",
  webm: "video/webm",
  webp: "image/webp",
  mov: "video/quicktime",
};

type UploadedAssistantAttachment = { path: string; name: string; mimeType: string };

function attachmentMimeType(file: File) {
  if (allowedAttachmentTypes.has(file.type)) return file.type;
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const fallback = attachmentTypesByExtension[extension] ?? "";
  return allowedAttachmentTypes.has(fallback) ? fallback : "";
}

function AttachmentIcon({ file }: { file: File }) {
  const mimeType = attachmentMimeType(file);
  if (mimeType.startsWith("image/")) return <ImageIcon size={17} />;
  if (mimeType.startsWith("audio/")) return <Music2 size={17} />;
  if (mimeType.startsWith("video/")) return <Video size={17} />;
  return <FileText size={17} />;
}

function formatFileSize(bytes: number) {
  if (bytes === 0) return "0 KB";
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function attachmentFormat(file: File) {
  const extension = file.name.split(".").pop();
  return extension && extension !== file.name ? extension.toUpperCase() : "FILE";
}

function renderAssistantText(content: string) {
  return content.split(/(https?:\/\/[^\s]+)/g).map((part, index) => {
    if (!/^https?:\/\//i.test(part)) return part;
    const punctuation = part.match(/[),.!?;:]+$/)?.[0] ?? "";
    const href = punctuation ? part.slice(0, -punctuation.length) : part;
    return (
      <span key={index}>
        <a href={href} target="_blank" rel="noreferrer">
          {href}
        </a>
        {punctuation}
      </span>
    );
  });
}

export function AdminAssistant() {
  const dispatch = useAppDispatch();
  const { messages, pending, mode } = useAppSelector((state) => state.assistant);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function changeMode(nextMode: AssistantMode) {
    if (nextMode === mode) return;
    dispatch(setAssistantMode(nextMode));
    dispatch(clearAssistantHistory());
    if (nextMode === "general") {
      dispatch(
        addAssistantMessage({
          role: "assistant",
          content:
            "General mode can research current topics, jobs, and news. It does not access or change your portfolio.",
        }),
      );
    }
    setSelectedFiles([]);
    setError("");
  }

  function restoreModeWelcome() {
    if (mode === "general") {
      dispatch(
        addAssistantMessage({
          role: "assistant",
          content:
            "General mode can research current topics, jobs, and news. It does not access or change your portfolio.",
        }),
      );
    }
  }

  function selectFiles(event: ChangeEvent<HTMLInputElement>) {
    const pickedFiles = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (!pickedFiles.length) return;

    const combined = [...selectedFiles, ...pickedFiles].filter((file, index, list) =>
      list.findIndex(item => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified) === index
    );
    if (combined.length > maxAttachmentCount) {
      setError(`Attach up to ${maxAttachmentCount} files per message.`);
      return;
    }
    const emptyFile = pickedFiles.find(file => file.size === 0);
    if (emptyFile) {
      setError(`${emptyFile.name} is empty.`);
      return;
    }
    const unsupported = pickedFiles.find(file => !attachmentMimeType(file));
    if (unsupported) {
      setError(`${unsupported.name} is not a supported document or media type.`);
      return;
    }
    const oversized = pickedFiles.find(file => file.size > maxAttachmentFileSize);
    if (oversized) {
      setError(`${oversized.name} exceeds the 10 MB per-file limit.`);
      return;
    }
    const totalSize = combined.reduce((total, file) => total + file.size, 0);
    if (totalSize > maxAttachmentTotalSize) {
      setError("Attachments must total 12 MB or less.");
      return;
    }

    setSelectedFiles(combined);
    setError("");
  }

  async function sendMessage(event?: FormEvent) {
    event?.preventDefault();
    const filesToSend = selectedFiles;
    const prompt = draft.trim();
    if ((!prompt && !filesToSend.length) || loading) return;
    const attachmentNames = filesToSend.map(file => file.name);
    const content = prompt || `Please review the attached file${attachmentNames.length === 1 ? "" : "s"}: ${attachmentNames.join(", ")}.`;
    const messageContent = filesToSend.length
      ? `${content}\n\nAttachments: ${attachmentNames.join(", ")}`
      : content;
    const nextMessages = [
      ...messages,
      { role: "user" as const, content: messageContent },
    ].slice(-40);
    dispatch(addAssistantMessage({ role: "user", content: messageContent }));
    setDraft("");
    setError("");
    setLoading(true);
    const uploadedAttachments: UploadedAssistantAttachment[] = [];
    let supabase: ReturnType<typeof createClient> | null = null;
    let requestError = "";
    try {
      if (filesToSend.length) {
        supabase = createClient();
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (sessionError || !session?.user.id) {
          throw new Error(sessionError?.message ?? "Your admin session has expired. Sign in again.");
        }
        for (const file of filesToSend) {
          const safeName = file.name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").slice(0, 100) || "attachment";
          const path = `assistant/${session.user.id}/${crypto.randomUUID()}-${safeName}`;
          const mimeType = attachmentMimeType(file);
          const { error: uploadError } = await supabase.storage
            .from("candidate-resumes")
            .upload(path, file, { contentType: mimeType, upsert: false });
          if (uploadError) throw new Error(`Could not upload ${file.name}: ${uploadError.message}`);
          uploadedAttachments.push({ path, name: file.name, mimeType });
        }
      }

      const response = await fetch("/api/admin/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, messages: nextMessages, attachments: uploadedAttachments }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(result.error ?? "Assistant request failed.");
      dispatch(
        addAssistantMessage({ role: "assistant", content: result.reply }),
      );
      dispatch(setAssistantPending(result.pendingAction ?? null));
      setSelectedFiles([]);
    } catch (error) {
      requestError = error instanceof Error ? error.message : "Assistant request failed.";
    } finally {
      if (supabase && uploadedAttachments.length) {
        try {
          const { error: cleanupError } = await supabase.storage
            .from("candidate-resumes")
            .remove(uploadedAttachments.map(attachment => attachment.path));
          if (cleanupError) {
            requestError = [requestError, `Temporary attachments could not be removed: ${cleanupError.message}`].filter(Boolean).join(" ");
          }
        } catch (cleanupError) {
          const cleanupMessage = cleanupError instanceof Error ? cleanupError.message : "unknown storage error";
          requestError = [requestError, `Temporary attachments could not be removed: ${cleanupMessage}`].filter(Boolean).join(" ");
        }
      }
      setLoading(false);
    }
    if (requestError) setError(requestError);
    if (!requestError) {
      setError("");
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function confirmChanges() {
    if (!pending || loading) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: pending }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error ?? "Could not apply the changes.");
      dispatch(
        addAssistantMessage({ role: "assistant", content: result.reply }),
      );
      dispatch(setAssistantPending(null));
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not apply the changes.",
      );
    } finally {
      setLoading(false);
    }
  }

  function cancelChanges() {
    dispatch(setAssistantPending(null));
    dispatch(
      addAssistantMessage({
        role: "assistant",
        content: "Okay, I cancelled that change. Nothing was saved.",
      }),
    );
  }

  function clearHistory() {
    if (
      window.confirm(
        "Clear this assistant conversation for the current session?",
      )
    ) {
      dispatch(clearAssistantHistory());
      restoreModeWelcome();
      setSelectedFiles([]);
      setError("");
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <div className={`assistant-shell assistant-shell-${mode}`}>
      <div className="assistant-intro glass-card card">
        <div className="eyebrow">
          <Sparkles size={15} /> Private admin Assistant
        </div>
        <div className="assistant-heading-row">
          <div>
            <h2>{mode === "portfolio" ? "Manage your portfolio by chat." : "Ask about anything."}</h2>
            <p className="muted">
              {mode === "portfolio"
                ? "Portfolio mode follows your existing portfolio rules. Every database change requires your confirmation."
                : "General mode can search the web for current information, including jobs and news. It cannot change portfolio data."}
            </p>
          </div>
          <div className="assistant-heading-actions">
            <label className="assistant-mode-control">
              <span>Mode</span>
              <select
                value={mode}
                onChange={(event) => {
                  if (event.target.value === "portfolio" || event.target.value === "general") {
                    changeMode(event.target.value);
                  }
                }}
                disabled={loading}
                aria-label="Assistant mode"
              >
                <option value="portfolio">Portfolio</option>
                <option value="general">General</option>
              </select>
            </label>
            <button
              className="btn assistant-clear"
              type="button"
              onClick={clearHistory}
              disabled={loading}
            >
              Clear chat
            </button>
          </div>
        </div>
        <div className="assistant-trust">
          <ShieldCheck size={16} />
          {mode === "portfolio"
            ? "Admin-only portfolio actions · Changes require confirmation"
            : "Web research with sources · No portfolio database access"}
        </div>
      </div>
      <div className="assistant-chat glass-card">
        <div className="assistant-messages">
          {messages.map((message, index) => (
            <div
              className={`assistant-message ${message.role}`}
              key={`${index}-${message.content.slice(0, 12)}`}
            >
              <span className="assistant-role">
                {message.role === "user" ? "You" : "Assistant"}
              </span>
              <p>{renderAssistantText(message.content)}</p>
            </div>
          ))}
          {loading && (
            <div className="assistant-message assistant">
              <span className="assistant-role">Assistant</span>
              <p className="assistant-typing">Thinking…</p>
            </div>
          )}
        </div>
        {pending && (
          <div className="assistant-confirm">
            <div>
              <strong>Confirm database changes?</strong>
              <p>{pending.summary}</p>
              <ul>
                {pending.changes.map((change, index) => (
                  <li key={`${change.section}-${index}`}>
                    <b>{change.operation}</b> {change.section}
                    {change.id ? ` · ${change.id}` : ""}
                  </li>
                ))}
              </ul>
            </div>
            <div className="assistant-confirm-actions">
              <button
                className="btn btn-primary"
                type="button"
                onClick={confirmChanges}
                disabled={loading}
              >
                <Check size={15} /> Confirm and save
              </button>
              <button
                className="btn"
                type="button"
                onClick={cancelChanges}
                disabled={loading}
              >
                <X size={15} /> Cancel
              </button>
            </div>
          </div>
        )}
        {error && <p className="error assistant-error">{error}</p>}
        <div className="assistant-composer">
          {selectedFiles.length > 0 && (
            <div className="assistant-attachments">
              <div className="assistant-attachments-heading">
                <strong>Attachments</strong>
                <span>
                  {selectedFiles.length} / {maxAttachmentCount} files ·{" "}
                  {formatFileSize(selectedFiles.reduce((total, file) => total + file.size, 0))} total
                </span>
              </div>
              <div className="assistant-file-list" role="list" aria-label="Selected attachments">
                {selectedFiles.map((file, index) => (
                  <div
                    className="assistant-file-item"
                    key={`${file.name}-${file.size}-${file.lastModified}`}
                    role="listitem"
                  >
                    <span className="assistant-file-icon" aria-hidden="true">
                      <AttachmentIcon file={file} />
                    </span>
                    <span className="assistant-file-details">
                      <strong title={file.name}>{file.name}</strong>
                      <span>
                        {attachmentFormat(file)} ·{" "}
                        {formatFileSize(file.size)}
                      </span>
                    </span>
                    <button
                      className="assistant-file-remove"
                      type="button"
                      onClick={() => setSelectedFiles(current => current.filter((_, fileIndex) => fileIndex !== index))}
                      disabled={loading}
                      aria-label={`Remove ${file.name}`}
                    >
                      <X size={15} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
          <form className="assistant-input" onSubmit={sendMessage}>
            <label className="btn assistant-attach" title="Attach documents or media">
              <Paperclip size={17} />
              <span className="assistant-attach-text">Attach</span>
              <input
                ref={fileInputRef}
                id="assistant-attachments"
                className="assistant-file-input"
                type="file"
                multiple
                accept=".pdf,.docx,.txt,image/jpeg,image/png,image/webp,audio/mpeg,audio/wav,audio/ogg,audio/aac,audio/flac,video/mp4,video/webm,video/quicktime"
                onChange={selectFiles}
                disabled={loading}
                aria-label="Select multiple documents or media files"
              />
            </label>
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={
                mode === "portfolio"
                  ? "Ask about your portfolio or attach files…"
                  : "Search jobs, news, or ask anything…"
              }
              aria-label="Ask the admin Assistant"
            />
            <button
              className="btn btn-primary"
              type="submit"
              disabled={loading || (!draft.trim() && !selectedFiles.length)}
              aria-label="Send message"
            >
              <Send size={16} />
            </button>
          </form>
          <p className="assistant-file-hint">PDF, DOCX, TXT, images, audio, or video · Up to 5 files, 12 MB total. Files are deleted after this message.</p>
        </div>
      </div>
    </div>
  );
}
