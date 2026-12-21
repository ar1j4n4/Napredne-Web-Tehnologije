import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { errorHandler, notFound } from "./lib/errors.js";
import menuRoutes from "./routes/menu.routes.js";
import authRoutes from "./routes/auth.routes.js";
import profileRoutes from "./routes/profile.routes.js";
import managerMeals from "./routes/manager.meals.routes.js";
import managerOrders from "./routes/manager.orders.routes.js";
import managerRefs from "./routes/manager.refs.routes.js";
import managerSlots from "./routes/manager.slots.routes.js";
import orders from "./routes/orders.routes.js";
import pickup from "./routes/pickup.routes.js";
import kitchen from "./routes/kitchen.routes.js";
import notifications from "./routes/notifications.routes.js";
import dashboardRoutes from "./routes/dashboard.routes.js";

export function createApp() {
  const app = express();
  // Only for the private Docker API directly behind the ONE trusted Caddy proxy.
  // Never expose the API port publicly with TRUST_PROXY=true.
  app.set("trust proxy", env.TRUST_PROXY ? 1 : false);
  app.use(helmet({ contentSecurityPolicy: env.NODE_ENV === "production" ? undefined : false }));
  app.use(cors({ origin: env.CLIENT_URL }));
  app.use(express.json({ limit: "100kb" }));
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "mealsync-api" });
  });
  app.use("/api/menu", menuRoutes);
  app.use("/api/auth", authRoutes);
  app.use("/api/profile", profileRoutes);
  app.use("/api/manager/meals", managerMeals);
  app.use("/api/manager/orders", managerOrders);
  app.use("/api/manager", managerRefs);
  app.use("/api/manager/slots", managerSlots);
  app.use("/api/pickup-slots", pickup);
  app.use("/api/orders", orders);
  app.use("/api/kitchen", kitchen);
  app.use("/api/notifications", notifications);
  app.use("/api/dashboard", dashboardRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
