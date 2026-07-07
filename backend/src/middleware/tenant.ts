import { Request, Response, NextFunction } from "express";

// Every request that touches activity data must carry team/user context.
// In a real deployment this would come from a verified session/JWT; here we
// read it from headers set by the simulated login screen on the frontend.
export interface TenantContext {
  tenantId: string;
  actorId: string;
  actorName: string;
  actorRole: "Admin" | "Member";
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      ctx?: TenantContext;
    }
  }
}

export function requireTenantContext(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const tenantId = req.header("x-tenant-id");
  const actorId = req.header("x-actor-id");
  const actorName = req.header("x-actor-name");
  const actorRole = req.header("x-actor-role");

  if (!tenantId || !actorId || !actorName || !actorRole) {
    return res.status(401).json({
      error:
        "Missing team/user context headers (x-tenant-id, x-actor-id, x-actor-name, x-actor-role). Please log in again.",
    });
  }

  if (actorRole !== "Admin" && actorRole !== "Member") {
    return res.status(400).json({ error: "Invalid x-actor-role header." });
  }

  req.ctx = { tenantId, actorId, actorName, actorRole };
  next();
}
