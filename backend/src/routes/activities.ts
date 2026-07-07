import { Router, Request, Response } from "express";
import Activity from "../models/Activity";
import { requireTenantContext } from "../middleware/tenant";
import { upload, classifyFile } from "../middleware/upload";
import { broadcastActivity, broadcastDelete } from "../socket";

const router = Router();

// Every route below is tenant-scoped: requireTenantContext guarantees
// req.ctx is populated, and every query/write below filters or stamps
// documents with req.ctx.tenantId. This is what prevents one workspace's
// data from ever leaking into another's response.
router.use(requireTenantContext);

/**
 * POST /activities
 * Creates a generic activity (LOGIN, LOGOUT, POST_CREATED, TASK_COMPLETED, ...).
 * Optimized for high write throughput: single insert, no joins, no read-before-write.
 */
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

/**
 * POST /activities/upload
 * Accepts a single file via Multer, stores it on local disk, and records a
 * FILE_UPLOADED activity whose metadata carries the static file URL.
 */
router.post(
  "/upload",
  upload.single("file"),
  async (req: Request, res: Response) => {
    try {
      const ctx = req.ctx!;
      if (!req.file) {
        return res.status(400).json({ error: "No file uploaded" });
      }

      // multer puts non-file fields on req.body. clientTempId is the id the
      // frontend used for its optimistic placeholder row (same pattern as
      // the plain POST /activities route below); echoing it back as
      // entityId lets the client swap the placeholder in place instead of
      // inserting a second row when the real-time broadcast arrives.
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

/**
 * GET /activities?cursor=<ISO_DATE>&limit=20
 *
 * Cursor-based pagination ONLY — no skip()/offset. We ask MongoDB for
 * documents strictly older than the cursor timestamp, sorted by createdAt
 * descending, and let the compound { tenantId, createdAt } index satisfy
 * both the filter and the sort directly (no in-memory sort, no scanning
 * past already-seen documents). This keeps the query's cost roughly
 * constant regardless of how deep the user has scrolled, which is what
 * skip()-based paging cannot offer once the offset gets large.
 */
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

/**
 * DELETE /activities/:id
 * RBAC-guarded: only Admins for the requesting tenant may delete, and the
 * lookup is scoped to tenantId so an Admin from one workspace can never
 * delete another workspace's record even if they guess an id.
 */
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

    // Record the deletion itself as an auditable event.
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
