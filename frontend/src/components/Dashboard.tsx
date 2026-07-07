import { useCallback, useState } from "react";
import { Activity, Profile } from "../types";
import { logActivity } from "../api/client";
import ActionCenter from "./ActionCenter";
import AuditFeed from "./AuditFeed";

interface Props {
  profile: Profile;
  onLogout: () => void;
}

const workspaceAccent: Record<string, string> = {
  "Alpha Workspace": "border-signal-alpha/40 text-signal-alpha",
  "Beta Workspace": "border-signal-beta/40 text-signal-beta",
};

export default function Dashboard({ profile, onLogout }: Props) {
  const [activities, setActivities] = useState<Activity[]>([]);

  const handleOptimisticAdd = useCallback((activity: Activity) => {
    setActivities((prev) => [activity, ...prev]);
  }, []);

  const handleConfirm = useCallback((tempId: string, confirmed: Activity) => {
    setActivities((prev) => {
      // The server also broadcasts this same activity to us over the socket
      // (we're a member of our own tenant room), so by the time this HTTP
      // response arrives the real-time listener may have already inserted
      // it. Guard against adding it twice: if the confirmed id is already
      // present, just drop the leftover temp placeholder instead of adding
      // a second copy.
      if (prev.some((a) => a._id === confirmed._id)) {
        return prev.filter((a) => a._id !== tempId);
      }
      return prev.map((a) => (a._id === tempId ? confirmed : a));
    });
  }, []);

  const handleRollback = useCallback((tempId: string) => {
    setActivities((prev) => prev.filter((a) => a._id !== tempId));
  }, []);

  async function handleLogout() {
    try {
      await logActivity(profile, "LOGOUT", profile.actorId, {
        text: `${profile.actorName} logged out`,
      });
    } catch (err) {
      console.error("Failed to record logout activity:", err);
    } finally {
      onLogout();
    }
  }

  return (
    <div className="min-h-screen bg-ink-950">
      <header className="border-b border-ink-700 bg-ink-900/60 backdrop-blur sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-mono text-mist-400 uppercase tracking-wider">
              Logged in as
            </p>
            <p className="font-display font-medium text-mist-100">
              {profile.actorName}{" "}
              <span
                className={`text-xs font-mono border rounded-full px-2 py-0.5 ml-1 ${workspaceAccent[profile.tenantId] ?? "border-ink-600 text-mist-400"}`}
              >
                {profile.tenantId} · {profile.role}
              </span>
            </p>
          </div>
          <button
            onClick={handleLogout}
            className="text-sm font-medium text-mist-100 border border-ink-600 hover:border-signal-danger hover:text-signal-danger rounded-lg px-4 py-2 transition-colors"
          >
            Logout
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ActionCenter
          profile={profile}
          onOptimisticAdd={handleOptimisticAdd}
          onConfirm={handleConfirm}
          onRollback={handleRollback}
        />
        <AuditFeed profile={profile} activities={activities} setActivities={setActivities} />
      </main>
    </div>
  );
}
