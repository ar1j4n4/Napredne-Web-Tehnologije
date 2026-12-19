import { createApp } from "./app.js";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { configureSockets } from "./sockets/index.js";
import { setRealtimeServer } from "./sockets/realtime.js";
import { env } from "./config/env.js";
import { startMaintenanceScheduler } from "./jobs/scheduler.js";

const app = createApp();
const server = createServer(app);
const io = new Server(server,{cors:{origin:env.CLIENT_URL}});

configureSockets(io);

server.listen(env.PORT, () => {
  console.log(`MealSync API sluša na http://localhost:${env.PORT}`);
});

const stopMaintenance = startMaintenanceScheduler();

function shutdown() {
  stopMaintenance();
  setRealtimeServer(null);
  io.close(() => process.exit(0));

}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
