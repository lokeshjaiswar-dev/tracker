import { io, Socket } from "socket.io-client";
import { API_BASE } from "./client";

let socket: Socket | null = null;

/** Lazily creates (or reuses) a single shared socket connection. */
export function getSocket(): Socket {
  if (!socket) {
    socket = io(API_BASE, { autoConnect: true, reconnection: true });
  }
  return socket;
}

/** Joins the isolated room for a tenant so this client only receives that workspace's events. */
export function joinTenantRoom(tenantId: string) {
  getSocket().emit("join", tenantId);
}
