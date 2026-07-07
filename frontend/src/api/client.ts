import axios from "axios";
import { Activity, FeedPage, Profile } from "../types";

export const API_BASE = "http://localhost:4000";

function contextHeaders(profile: Profile) {
  return {
    "x-tenant-id": profile.tenantId,
    "x-actor-id": profile.actorId,
    "x-actor-name": profile.actorName,
    "x-actor-role": profile.role,
  };
}

export async function logActivity(
  profile: Profile,
  type: string,
  entityId: string,
  metadata: Record<string, unknown> = {}
): Promise<Activity> {
  const res = await axios.post(
    `${API_BASE}/activities`,
    { type, entityId, metadata },
    { headers: contextHeaders(profile) }
  );
  return res.data;
}

export async function fetchFeedPage(
  profile: Profile,
  cursor: string | null,
  limit = 20
): Promise<FeedPage> {
  const res = await axios.get(`${API_BASE}/activities`, {
    headers: contextHeaders(profile),
    params: cursor ? { cursor, limit } : { limit },
  });
  return res.data;
}

export async function uploadFile(
  profile: Profile,
  file: File,
  options: { text?: string; clientTempId?: string } = {}
): Promise<Activity> {
  const form = new FormData();
  form.append("file", file);
  if (options.text) form.append("text", options.text);
  if (options.clientTempId) form.append("clientTempId", options.clientTempId);
  const res = await axios.post(`${API_BASE}/activities/upload`, form, {
    headers: { ...contextHeaders(profile), "Content-Type": "multipart/form-data" },
  });
  return res.data;
}

export async function deleteActivity(
  profile: Profile,
  id: string
): Promise<void> {
  await axios.delete(`${API_BASE}/activities/${id}`, {
    headers: contextHeaders(profile),
  });
}
