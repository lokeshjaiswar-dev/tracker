import { useState } from "react";
import { DEMO_PROFILES, Profile } from "../types";
import { logActivity } from "../api/client";

interface Props {
  onLogin: (profile: Profile) => void;
}

const roleAccent: Record<string, string> = {
  Admin: "text-signal-admin border-signal-admin/40",
  Member: "text-mist-400 border-ink-600",
};

export default function LoginPage({ onLogin }: Props) {
  const [selected, setSelected] = useState<Profile>(DEMO_PROFILES[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogin() {
    setLoading(true);
    setError(null);
    try {
      await logActivity(selected, "LOGIN", selected.actorId, {
        text: `${selected.actorName} logged in`,
      });
      onLogin(selected);
    } catch (err) {
      console.error(err);
      setError(
        "Could not reach the backend. Confirm the API is running on http://localhost:4000."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-ink-950 px-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-mist-400 mb-2">
            Workspace Access
          </p>
          <h1 className="font-display text-3xl font-semibold text-mist-100">
            Choose a profile to continue
          </h1>
        </div>

        <div className="bg-ink-900 border border-ink-700 rounded-2xl p-6 shadow-2xl shadow-black/40">
          <div className="space-y-2 mb-6">
            {DEMO_PROFILES.map((profile) => {
              const isActive = selected.actorId === profile.actorId;
              return (
                <button
                  key={profile.actorId}
                  onClick={() => setSelected(profile)}
                  className={`w-full text-left px-4 py-3 rounded-xl border transition-all ${
                    isActive
                      ? "bg-ink-800 border-signal-alpha/60 ring-1 ring-signal-alpha/40"
                      : "bg-ink-900 border-ink-700 hover:border-ink-600"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-display font-medium text-mist-100">
                        {profile.actorName}
                      </p>
                      <p className="text-xs text-mist-400 mt-0.5">
                        {profile.tenantId}
                      </p>
                    </div>
                    <span
                      className={`text-[10px] font-mono uppercase px-2 py-1 rounded-full border ${roleAccent[profile.role]}`}
                    >
                      {profile.role}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {error && (
            <p className="text-signal-danger text-sm mb-4 bg-signal-danger/10 border border-signal-danger/30 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <button
            onClick={handleLogin}
            disabled={loading}
            className="w-full bg-signal-alpha hover:bg-signal-alpha/90 disabled:opacity-60 text-white font-medium py-3 rounded-xl transition-colors"
          >
            {loading ? "Logging in…" : `Log in as ${selected.actorName}`}
          </button>
        </div>

        <p className="text-center text-xs text-mist-400 mt-6 font-mono">
          Selecting a profile determines your workspace boundary for this session.
        </p>
      </div>
    </div>
  );
}
