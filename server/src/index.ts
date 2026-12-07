import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { startMaintenanceScheduler } from "./jobs/scheduler.js";

const app = createApp();
const server = app.listen(env.PORT, () => {
  console.log(`MealSync API sluša na http://localhost:${env.PORT}`);
});

const stopMaintenance = startMaintenanceScheduler();

function shutdown() {
  stopMaintenance();
  server.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
