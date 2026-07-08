import { io, Socket } from "socket.io-client";
import { API_BASE } from "./client";

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(API_BASE, { autoConnect: true, reconnection: true });
  }
  return socket;
}

export function joinTenantRoom(tenantId: string) {
  getSocket().emit("join", tenantId);
}
