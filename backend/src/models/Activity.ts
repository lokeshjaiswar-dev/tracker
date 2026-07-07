import { Schema, model, Document, Types } from "mongoose";

// The full set of activity types the system knows how to record.
export type ActivityType =
  | "LOGIN"
  | "LOGOUT"
  | "POST_CREATED"
  | "TASK_COMPLETED"
  | "FILE_UPLOADED"
  | "POST_DELETED";

export interface IActivityMetadata {
  text?: string;
  fileUrl?: string;
  fileType?: "image" | "video" | "other";
  [key: string]: unknown;
}

export interface IActivity extends Document {
  tenantId: string; // Team / Workspace name, e.g. "Alpha Workspace"
  actorId: string; // Stable id for the simulated user, e.g. "lokesh"
  actorName: string; // Display name, e.g. "Lokesh"
  actorRole: "Admin" | "Member";
  type: ActivityType;
  entityId: string; // id of the thing this activity refers to (post id, upload id, etc.)
  metadata: IActivityMetadata;
  createdAt: Date;
}

const ActivitySchema = new Schema<IActivity>(
  {
    tenantId: { type: String, required: true, index: true },
    actorId: { type: String, required: true },
    actorName: { type: String, required: true },
    actorRole: { type: String, enum: ["Admin", "Member"], required: true },
    type: {
      type: String,
      enum: [
        "LOGIN",
        "LOGOUT",
        "POST_CREATED",
        "TASK_COMPLETED",
        "FILE_UPLOADED",
        "POST_DELETED",
      ],
      required: true,
    },
    entityId: { type: String, required: true },
    metadata: { type: Schema.Types.Mixed, default: {} },
    createdAt: { type: Date, default: Date.now },
  },
  {
    // We manage createdAt manually (used as the pagination cursor) so we
    // disable Mongoose's automatic timestamps to avoid a second, redundant field.
    timestamps: false,
    versionKey: false,
  }
);

// Compound index: every tenant-scoped feed query filters by tenantId and
// sorts by createdAt descending. This index lets MongoDB satisfy both the
// filter and the sort from the index itself (no in-memory sort, no full
// collection scan), which is what makes cursor pagination on this endpoint fast
// even once a tenant has tens of millions of documents.
ActivitySchema.index({ tenantId: 1, createdAt: -1 });

export default model<IActivity>("Activity", ActivitySchema);
