import { useRef, useState } from "react";
import { Activity, ActivityType, Profile } from "../types";
import { logActivity, uploadFile } from "../api/client";

interface Props {
  profile: Profile;
  // Lets the parent own the single source of truth for the feed list, while
  // this component only needs to append/patch/roll back entries in it.
  onOptimisticAdd: (activity: Activity) => void;
  onConfirm: (tempId: string, confirmed: Activity) => void;
  onRollback: (tempId: string, errorMessage: string) => void;
}

const POST_TYPES: { value: ActivityType; label: string }[] = [
  { value: "POST_CREATED", label: "Post created" },
  { value: "TASK_COMPLETED", label: "Task completed" },
];

export default function ActionCenter({
  profile,
  onOptimisticAdd,
  onConfirm,
  onRollback,
}: Props) {
  const [type, setType] = useState<ActivityType>("POST_CREATED");
  const [text, setText] = useState("");
  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [stagedPreviewUrl, setStagedPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Selecting a file only *stages* it — it does not upload or submit
  // anything by itself. It's attached to whatever gets posted next, and can
  // be removed again before posting.
  function handleFilePicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (stagedPreviewUrl) URL.revokeObjectURL(stagedPreviewUrl);
    setStagedFile(file);
    setStagedPreviewUrl(URL.createObjectURL(file));
  }

  function clearStagedFile() {
    if (stagedPreviewUrl) URL.revokeObjectURL(stagedPreviewUrl);
    setStagedFile(null);
    setStagedPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleSubmit() {
    const trimmed = text.trim();
    if ((!trimmed && !stagedFile) || submitting) return;
    setSubmitting(true);
    setBanner(null);

    // --- Optimistic UI update -------------------------------------------
    // Build a temporary activity with a client-generated id and append it
    // to the feed immediately, before the network round-trip completes.
    const tempId = `temp-${Date.now()}`;
    const optimisticActivity: Activity = {
      _id: tempId,
      tenantId: profile.tenantId,
      actorId: profile.actorId,
      actorName: profile.actorName,
      actorRole: profile.role,
      type: stagedFile ? "FILE_UPLOADED" : type,
      entityId: tempId,
      metadata: {
        text: trimmed || undefined,
        ...(stagedFile
          ? {
              fileUrl: stagedPreviewUrl!,
              fileType: stagedFile.type.startsWith("video/") ? "video" : "image",
              originalName: stagedFile.name,
            }
          : {}),
      },
      createdAt: new Date().toISOString(),
    };
    onOptimisticAdd(optimisticActivity);

    const fileToSend = stagedFile;
    setText("");
    clearStagedFile();

    try {
      const confirmed = fileToSend
        ? await uploadFile(profile, fileToSend, { text: trimmed || undefined, clientTempId: tempId })
        : await logActivity(profile, type, tempId, { text: trimmed });
      // Swap the temp entry for the server-confirmed one (real _id, timestamp).
      onConfirm(tempId, confirmed);
    } catch (err) {
      console.error(err);
      // --- Rollback: remove the speculative entry and surface the error.
      onRollback(tempId, "Failed to save post. It has been removed from the feed.");
      setBanner("Could not save your post — the change was rolled back.");
    } finally {
      setSubmitting(false);
    }
  }

  const canSubmit = !submitting && (text.trim().length > 0 || !!stagedFile);

  return (
    <div className="bg-ink-900 border border-ink-700 rounded-2xl p-5">
      <h2 className="font-display font-semibold text-mist-100 mb-4">
        Action Center
      </h2>

      {banner && (
        <div className="mb-4 text-sm bg-signal-danger/10 border border-signal-danger/30 text-signal-danger rounded-lg px-3 py-2">
          {banner}
        </div>
      )}

      <div className="space-y-3">
        <select
          value={type}
          onChange={(e) => setType(e.target.value as ActivityType)}
          disabled={!!stagedFile}
          className="w-full bg-ink-800 border border-ink-700 text-mist-100 text-sm rounded-lg px-3 py-2 focus:outline-none focus:ring-1 focus:ring-signal-alpha disabled:opacity-50"
        >
          {POST_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>

        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="What's happening?"
          rows={3}
          className="w-full bg-ink-800 border border-ink-700 text-mist-100 text-sm rounded-lg px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-signal-alpha placeholder:text-mist-400"
        />

        {stagedFile && stagedPreviewUrl && (
          <div className="flex items-center gap-3 bg-ink-800 border border-ink-700 rounded-lg p-2">
            {stagedFile.type.startsWith("video/") ? (
              <video src={stagedPreviewUrl} className="w-14 h-14 object-cover rounded bg-black" muted />
            ) : (
              <img src={stagedPreviewUrl} alt="Preview" className="w-14 h-14 object-cover rounded" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs text-mist-100 truncate">{stagedFile.name}</p>
              <p className="text-[11px] text-mist-400">Attached · will send with your post</p>
            </div>
            <button
              onClick={clearStagedFile}
              className="text-mist-400 hover:text-signal-danger text-sm px-1"
              title="Remove attachment"
            >
              ✕
            </button>
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="flex-1 bg-signal-alpha hover:bg-signal-alpha/90 disabled:opacity-50 text-white text-sm font-medium py-2.5 rounded-lg transition-colors"
          >
            {submitting ? "Posting…" : "Post"}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*"
            onChange={handleFilePicked}
            className="hidden"
            id="file-upload-input"
          />
          <label
            htmlFor="file-upload-input"
            className="cursor-pointer text-sm font-medium text-mist-100 border border-ink-600 hover:border-mist-400 rounded-lg px-4 py-2.5 transition-colors"
          >
            {stagedFile ? "Change file" : "Attach"}
          </label>
        </div>
      </div>
    </div>
  );
}
