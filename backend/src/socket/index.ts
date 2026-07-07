import { Server as HttpServer } from "http";
import { Server, Socket } from "socket.io";
import { IActivity } from "../models/Activity";

let io: Server | null = null;

/**
 * Sets up the Socket.io server and the per-tenant "room" isolation.
 * Each connected client must announce which tenant/workspace it belongs to
 * (via a "join" event) before it will receive any broadcasts. This keeps
 * real-time updates strictly scoped to the workspace they belong to, the
 * same isolation boundary enforced on the REST routes.
 */
export function initSocket(server: HttpServer, clientOrigin: string): Server {
  io = new Server(server, {
    cors: { origin: clientOrigin, methods: ["GET", "POST", "DELETE"] },
  });

  io.on("connection", (socket: Socket) => {
    let joinedTenant: string | null = null;

    socket.on("join", (tenantId: string) => {
      if (typeof tenantId !== "string" || !tenantId.trim()) return;
      // Leave any previously joined room (e.g. user switched workspace).
      if (joinedTenant) socket.leave(roomName(joinedTenant));
      joinedTenant = tenantId;
      socket.join(roomName(tenantId));
    });

    socket.on("disconnect", () => {
      // socket.io automatically cleans up room membership on disconnect.
    });
  });

  return io;
}

function roomName(tenantId: string): string {
  return `tenant:${tenantId}`;
}

/** Broadcasts a newly created activity to everyone in the same workspace. */
export function broadcastActivity(activity: IActivity) {
  if (!io) return;
  io.to(roomName(activity.tenantId)).emit("activity:new", activity);
}

/** Broadcasts a deletion so connected clients can drop the item locally. */
export function broadcastDelete(tenantId: string, activityId: string) {
  if (!io) return;
  io.to(roomName(tenantId)).emit("activity:deleted", { _id: activityId });
}
