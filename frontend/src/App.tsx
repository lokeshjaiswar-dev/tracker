import { useState } from "react";
import { Profile } from "./types";
import LoginPage from "./components/LoginPage";
import Dashboard from "./components/Dashboard";

export default function App() {
  const [profile, setProfile] = useState<Profile | null>(null);

  if (!profile) {
    return <LoginPage onLogin={setProfile} />;
  }

  return <Dashboard profile={profile} onLogout={() => setProfile(null)} />;
}
