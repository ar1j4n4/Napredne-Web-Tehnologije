import type { Server } from "socket.io";
import { prisma } from "../lib/prisma.js";
import { verifyToken } from "../services/auth.service.js";
import { setRealtimeServer } from "./realtime.js";

export function configureSockets(
  io: Server,
  options: { recheckIntervalMs?: number } = {},
) {
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;

      if (typeof token !== "string" || !token)
        return next(new Error("UNAUTHENTICATED"));

      const auth = verifyToken(token);

      if (
        !auth.userId ||
        !["CUSTOMER", "KITCHEN", "MANAGER"].includes(auth.role)
      )
        return next(new Error("UNAUTHENTICATED"));

      const user = await prisma.user.findUnique({
        where: { id: auth.userId },
        select: { role: true },
      });

      if (!user || user.role !== auth.role)
        return next(new Error("SESSION_REVOKED"));

      socket.data.auth = auth;
      socket.data.token = token;

      next();
    } catch {
      next(new Error("UNAUTHENTICATED"));
    }
  });

  io.on("connection", (socket) => {
    const auth = socket.data.auth as { userId: string; role: string };

    // Room membership always comes from a signed, database-verified identity.
    socket.join(`user:${auth.userId}`);
    socket.join(`role:${auth.role}`);
    socket.emit("session:ready", { role: auth.role });

    // Revocation and JWT expiry bound active socket access too (single-node model).
    let checking = false;

    const interval = setInterval(async () => {
      if (checking || !socket.connected) return;
      checking = true;

      try {
        verifyToken(socket.data.token as string);

        const user = await prisma.user.findUnique({
          where: { id: auth.userId },
          select: { role: true },
        });
        if (!user || user.role !== auth.role) socket.disconnect(true);
      } catch {
        socket.disconnect(true);
      } finally {
        checking = false;
      }
    }, options.recheckIntervalMs ?? 10_000);
    socket.on("disconnect", () => clearInterval(interval));
  });
  setRealtimeServer(io);
}
