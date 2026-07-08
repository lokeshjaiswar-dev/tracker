import { Router, Request, Response } from "express";
import Activity from "../models/Activity";
import { requireTenantContext } from "../middleware/tenant";
import { upload, classifyFile } from "../middleware/upload";
import { broadcastActivity, broadcastDelete } from "../socket";

const router = Router();

router.use(requireTenantContext);

router.post("/", async (req: Request, res: Response) => {
  try {
    const { type, entityId, metadata } = req.body;
    const ctx = req.ctx!;

    if (!type || !entityId) {
      return res.status(400).json({ error: "type and entityId are required" });
    }

    const activity = await Activity.create({
      tenantId: ctx.tenantId,
      actorId: ctx.actorId,
      actorName: ctx.actorName,
      actorRole: ctx.actorRole,
      type,
      entityId,
      metadata: metadata ?? {},
      createdAt: new Date(),
    });

    broadcastActivity(activity);
    return res.status(201).json(activity);
  } catch (err) {
    console.error("POST /activities failed:", err);
    return res.status(500).json({ error: "Failed to create activity" });
  }
});

router.post(
  "/upload",
  upload.single("file"),
  async (req: Request, res: Response) => {
    try {
      const ctx = req.ctx!;
      if (!req.file) {
        return res.status(400).json({ error: "No file uploaded" });
      }

      const { text, clientTempId } = req.body as { text?: string; clientTempId?: string };

      const fileType = classifyFile(req.file.mimetype);
      const fileUrl = `/uploads/${req.file.filename}`;

      const activity = await Activity.create({
        tenantId: ctx.tenantId,
        actorId: ctx.actorId,
        actorName: ctx.actorName,
        actorRole: ctx.actorRole,
        type: "FILE_UPLOADED",
        entityId: clientTempId || req.file.filename,
        metadata: {
          text: text || undefined,
          fileUrl,
          fileType,
          originalName: req.file.originalname,
          storedFilename: req.file.filename,
        },
        createdAt: new Date(),
      });

      broadcastActivity(activity);
      return res.status(201).json(activity);
    } catch (err) {
      console.error("POST /activities/upload failed:", err);
      return res.status(500).json({ error: "Upload failed" });
    }
  }
);

router.get("/", async (req: Request, res: Response) => {
  try {
    const ctx = req.ctx!;
    const limit = Math.min(parseInt(String(req.query.limit ?? "20"), 10) || 20, 100);
    const cursor = req.query.cursor as string | undefined;

    const filter: Record<string, unknown> = { tenantId: ctx.tenantId };
    if (cursor) {
      const cursorDate = new Date(cursor);
      if (isNaN(cursorDate.getTime())) {
        return res.status(400).json({ error: "Invalid cursor" });
      }
      filter.createdAt = { $lt: cursorDate };
    }

    const activities = await Activity.find(filter)
      // Projection: only the fields the feed UI actually renders.
      .select("tenantId actorId actorName actorRole type entityId metadata createdAt")
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    const nextCursor =
      activities.length === limit
        ? activities[activities.length - 1].createdAt.toISOString()
        : null;

    return res.json({
      activities,
      nextCursor,
      hasMore: nextCursor !== null,
    });
  } catch (err) {
    console.error("GET /activities failed:", err);
    return res.status(500).json({ error: "Failed to fetch activities" });
  }
});

router.delete("/:id", async (req: Request, res: Response) => {
  try {
    const ctx = req.ctx!;
    if (ctx.actorRole !== "Admin") {
      return res.status(403).json({
        error: "403 Unauthorized: Only Workspace Admins can purge audit records.",
      });
    }

    const deleted = await Activity.findOneAndDelete({
      _id: req.params.id,
      tenantId: ctx.tenantId,
    });

    if (!deleted) {
      return res.status(404).json({ error: "Activity not found" });
    }

    const deleteLog = await Activity.create({
      tenantId: ctx.tenantId,
      actorId: ctx.actorId,
      actorName: ctx.actorName,
      actorRole: ctx.actorRole,
      type: "POST_DELETED",
      entityId: String(deleted._id),
      metadata: { deletedType: deleted.type },
      createdAt: new Date(),
    });

    broadcastDelete(ctx.tenantId, String(deleted._id));
    broadcastActivity(deleteLog);

    return res.json({ success: true, deletedId: deleted._id });
  } catch (err) {
    console.error("DELETE /activities/:id failed:", err);
    return res.status(500).json({ error: "Failed to delete activity" });
  }
});

export default router;
