import { useCallback, useEffect, useRef, useState, memo } from "react";
import { Activity, ActivityType, Profile } from "../types";
import { deleteActivity, fetchFeedPage } from "../api/client";
import { getSocket, joinTenantRoom } from "../api/socket";

interface Props {
  profile: Profile;
  activities: Activity[];
  setActivities: React.Dispatch<React.SetStateAction<Activity[]>>;
}

const TYPE_LABEL: Record<ActivityType, string> = {
  LOGIN: "Logged in",
  LOGOUT: "Logged out",
  POST_CREATED: "posted",
  TASK_COMPLETED: "completed a task",
  FILE_UPLOADED: "uploaded a file",
  POST_DELETED: "deleted a record",
};

const FILTERS: { value: ActivityType | "ALL"; label: string }[] = [
  { value: "ALL", label: "All" },
  { value: "POST_CREATED", label: "Posts" },
  { value: "TASK_COMPLETED", label: "Tasks" },
  { value: "FILE_UPLOADED", label: "Files" },
  { value: "LOGIN", label: "Logins" },
];

export default function AuditFeed({ profile, activities, setActivities }: Props) {
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [filter, setFilter] = useState<ActivityType | "ALL">("ALL");
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const loadingRef = useRef(loading);
  loadingRef.current = loading;
  const hasMoreRef = useRef(hasMore);
  hasMoreRef.current = hasMore;
  const cursorRef = useRef(cursor);
  cursorRef.current = cursor;

  const fetchFeed = useCallback(
    async (nextCursor: string | null) => {
      setLoading(true);
      setErrorBanner(null);
      try {
        const page = await fetchFeedPage(profile, nextCursor);
        setActivities((prev) => {
          // De-dupe in case a real-time event arrived for something already
          // present on this page (can happen right at the scroll boundary).
          const existingIds = new Set(prev.map((a) => a._id));
          const merged = page.activities.filter((a) => !existingIds.has(a._id));
          return nextCursor ? [...prev, ...merged] : page.activities;
        });
        setCursor(page.nextCursor);
        setHasMore(page.hasMore);
      } catch (err) {
        console.error(err);
        setErrorBanner("Couldn't load the feed. Check your connection and try again.");
      } finally {
        setLoading(false);
        setInitialLoading(false);
      }
    },
    [profile, setActivities]
  );

  // Initial load + real-time subscription, re-run whenever the workspace changes.
  useEffect(() => {
    setActivities([]);
    setCursor(null);
    setHasMore(true);
    setInitialLoading(true);
    fetchFeed(null);

    joinTenantRoom(profile.tenantId);
    const socket = getSocket();

    const handleNew = (activity: Activity) => {
      if (activity.tenantId !== profile.tenantId) return; // extra safety net
      setActivities((prev) => {
        // Already added (e.g. the HTTP response for our own post/upload got
        // confirmed before this socket event arrived) — do nothing.
        if (prev.some((a) => a._id === activity._id)) return prev;

        // This activity started life as our own optimistic entry — its
        // entityId is the temp id we generated client-side. Replace that
        // placeholder in place rather than adding a second row, so the item
        // keeps its original position at the top instead of jumping.
        const pendingIndex = prev.findIndex((a) => a._id === activity.entityId);
        if (pendingIndex !== -1) {
          const next = [...prev];
          next[pendingIndex] = activity;
          return next;
        }

        // Genuinely new activity from someone else in the workspace.
        return [activity, ...prev];
      });
    };
    const handleDeleted = ({ _id }: { _id: string }) => {
      setActivities((prev) => prev.filter((a) => a._id !== _id));
    };

    socket.on("activity:new", handleNew);
    socket.on("activity:deleted", handleDeleted);

    return () => {
      socket.off("activity:new", handleNew);
      socket.off("activity:deleted", handleDeleted);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.tenantId]);

  const handleScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      const target = e.currentTarget;
      if (
        target.scrollHeight - target.scrollTop <= target.clientHeight + 10 &&
        hasMoreRef.current &&
        !loadingRef.current
      ) {
        fetchFeed(cursorRef.current);
      }
    },
    [fetchFeed]
  );

  async function handleDelete(id: string) {
    if (profile.role !== "Admin") {
      alert("403 Unauthorized: Only Workspace Admins can purge audit records.");
      return;
    }
    const snapshot = activities;
    setActivities((prev) => prev.filter((a) => a._id !== id)); // optimistic
    try {
      await deleteActivity(profile, id);
    } catch (err) {
      console.error(err);
      setActivities(snapshot); // rollback
      setErrorBanner("Delete failed — the record has been restored.");
    }
  }

  const visible = activities.filter((a) => filter === "ALL" || a.type === filter);

  return (
    <div className="bg-ink-900 border border-ink-700 rounded-2xl p-5 flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-display font-semibold text-mist-100">
          Real-Time Audit Tracker
        </h2>
        <span className="w-2 h-2 rounded-full bg-signal-admin animate-pulse" title="Live" />
      </div>

      <div className="flex flex-wrap gap-1.5 mb-4">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            onClick={() => setFilter(f.value)}
            className={`text-xs font-mono px-2.5 py-1 rounded-full border transition-colors ${
              filter === f.value
                ? "bg-signal-alpha/20 border-signal-alpha text-signal-alpha"
                : "border-ink-600 text-mist-400 hover:border-mist-400"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {errorBanner && (
        <div className="mb-3 text-sm bg-signal-danger/10 border border-signal-danger/30 text-signal-danger rounded-lg px-3 py-2">
          {errorBanner}
        </div>
      )}

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="feed-scroll overflow-y-auto pr-1 space-y-2"
        style={{ height: "350px" }}
      >
        {initialLoading ? (
          <FeedSkeleton />
        ) : visible.length === 0 ? (
          <EmptyState />
        ) : (
          visible.map((activity) => (
            <FeedItem
              key={activity._id}
              activity={activity}
              canDelete={profile.role === "Admin"}
              onDelete={handleDelete}
            />
          ))
        )}
        {loading && !initialLoading && (
          <p className="text-center text-xs text-mist-400 font-mono py-2">
            Loading more…
          </p>
        )}
        {!hasMore && !initialLoading && visible.length > 0 && (
          <p className="text-center text-xs text-mist-400 font-mono py-2">
            You've reached the beginning of this workspace's history.
          </p>
        )}
      </div>
    </div>
  );
}

// Memoized so unrelated feed updates (e.g. a new item prepended) don't force
// a re-render of every already-rendered row.
const FeedItem = memo(function FeedItem({
  activity,
  canDelete,
  onDelete,
}: {
  activity: Activity;
  canDelete: boolean;
  onDelete: (id: string) => void;
}) {
  const isPending = activity._id.startsWith("temp-");
  return (
    <div
      className={`animate-fade-in-up bg-ink-800 border border-ink-700 rounded-xl p-3 ${
        isPending ? "opacity-60" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm text-mist-100">
            <span className="font-medium">{activity.actorName}</span>{" "}
            <span className="text-mist-400">{TYPE_LABEL[activity.type]}</span>
          </p>
          {activity.metadata?.text && (
            <p className="text-sm text-mist-100 mt-1 break-words">
              {activity.metadata.text}
            </p>
          )}
          <p className="text-[11px] font-mono text-mist-400 mt-1">
            {new Date(activity.createdAt).toLocaleString()}
            {isPending && " · sending…"}
          </p>
        </div>
        {canDelete && !isPending && (
          <button
            onClick={() => onDelete(activity._id)}
            title="Delete"
            className="shrink-0 text-mist-400 hover:text-signal-danger transition-colors text-sm px-1"
          >
            ✕
          </button>
        )}
      </div>

      {activity.metadata?.fileUrl && activity.metadata.fileType === "video" && (
        <video controls className="w-full rounded bg-black mt-2">
          <source src={resolveUrl(activity.metadata.fileUrl)} />
        </video>
      )}
      {activity.metadata?.fileUrl && activity.metadata.fileType === "image" && (
        <img
          src={resolveUrl(activity.metadata.fileUrl)}
          alt={activity.metadata.originalName || "Uploaded file"}
          className="w-full rounded mt-2 max-h-56 object-cover"
        />
      )}
    </div>
  );
});

function resolveUrl(url: string): string {
  // Blob URLs (optimistic local previews) are already absolute; server
  // paths like /uploads/xyz.png need the API origin prefixed.
  if (url.startsWith("blob:") || url.startsWith("http")) return url;
  return `http://localhost:4000${url}`;
}

function EmptyState() {
  return (
    <div className="h-full flex flex-col items-center justify-center text-center px-4">
      <p className="text-mist-100 text-sm font-medium mb-1">No activity yet</p>
      <p className="text-mist-400 text-xs">
        Post something in the Action Center to start this workspace's audit trail.
      </p>
    </div>
  );
}

function FeedSkeleton() {
  return (
    <div className="space-y-2">
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className="h-16 rounded-xl bg-ink-800 border border-ink-700 animate-pulse"
        />
      ))}
    </div>
  );
}
