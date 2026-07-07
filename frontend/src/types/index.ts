export type Role = "Admin" | "Member";

export interface Profile {
  actorId: string;
  actorName: string;
  tenantId: string; // Team / Workspace name
  role: Role;
}

export type ActivityType =
  | "LOGIN"
  | "LOGOUT"
  | "POST_CREATED"
  | "TASK_COMPLETED"
  | "FILE_UPLOADED"
  | "POST_DELETED";

export interface ActivityMetadata {
  text?: string;
  fileUrl?: string;
  fileType?: "image" | "video" | "other";
  originalName?: string;
  deletedType?: string;
  [key: string]: unknown;
}

export interface Activity {
  _id: string;
  tenantId: string;
  actorId: string;
  actorName: string;
  actorRole: Role;
  type: ActivityType;
  entityId: string;
  metadata: ActivityMetadata;
  createdAt: string;
}

export interface FeedPage {
  activities: Activity[];
  nextCursor: string | null;
  hasMore: boolean;
}

// The three simulated login profiles the spec calls for.
export const DEMO_PROFILES: Profile[] = [
  { actorId: "lokesh", actorName: "Lokesh", tenantId: "Alpha Workspace", role: "Admin" },
  { actorId: "rahul", actorName: "Rahul", tenantId: "Alpha Workspace", role: "Member" },
  { actorId: "amit", actorName: "Amit", tenantId: "Beta Workspace", role: "Admin" },
];
