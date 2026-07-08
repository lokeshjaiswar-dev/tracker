import { Schema, model, Document, Types } from "mongoose";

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
  tenantId: string; 
  actorId: string; 
  actorName: string; 
  actorRole: "Admin" | "Member";
  type: ActivityType;
  entityId: string; 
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
    timestamps: false,
    versionKey: false,
  }
);

ActivitySchema.index({ tenantId: 1, createdAt: -1 });

export default model<IActivity>("Activity", ActivitySchema);
