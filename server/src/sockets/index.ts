import type { Server } from "socket.io";
import { verifyToken } from "../services/auth.service.js";
import { setRealtimeServer } from "./realtime.js";

export function configureSockets(io: Server) {
  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if(typeof token!=="string"||!token) return next(new Error("UNAUTHENTICATED"));
      const auth=verifyToken(token);
      if(!auth.userId || !["CUSTOMER","KITCHEN","MANAGER"].includes(auth.role)) return next(new Error("UNAUTHENTICATED"));
      socket.data.auth=auth;
      next();
    } catch { next(new Error("UNAUTHENTICATED")); }
  });
  io.on("connection", socket => {
    const auth=socket.data.auth as {userId:string;role:string};
    // Never join rooms from client-supplied user IDs or role strings.
    socket.join(`user:${auth.userId}`);
    socket.join(`role:${auth.role}`);
    socket.emit("session:ready",{role:auth.role});
  });
  setRealtimeServer(io);
}
