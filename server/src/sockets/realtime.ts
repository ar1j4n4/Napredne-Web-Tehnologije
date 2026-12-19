import type { Server } from "socket.io";

let instance: Server | null = null;

export function setRealtimeServer(io: Server | null) {
  instance = io;
}
export function emitToUser(userId: string, event: string, payload: unknown) {
  instance?.to(`user:${userId}`).emit(event, payload);
}
export function emitToKitchen(event: string, payload: unknown) {
  instance?.to("role:KITCHEN").emit(event, payload);
}
export function emitToManagers(event: string, payload: unknown) {
  instance?.to("role:MANAGER").emit(event, payload);
}
