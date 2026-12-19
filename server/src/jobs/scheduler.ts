import { emitToUser, emitToKitchen, emitToManagers } from "../sockets/realtime.js";
import { env } from "../config/env.js";
import { runMaintenance } from "./maintenance.js";

export async function runScheduledMaintenance(now = new Date()) {
  const result = await runMaintenance(now);

  for (const changed of result.changed) {
    emitToUser(changed.userId, "order:updated", {
      id: changed.id,
      status: changed.status,
    });
    emitToUser(changed.userId, "notification:new", { orderId: changed.id });
    emitToKitchen("order:updated", { id: changed.id, status: changed.status });
    emitToManagers("order:updated", { id: changed.id, status: changed.status });
  }
  if (result.closedSlots > 0)
    emitToManagers("slots:changed", { reason: "maintenance" });
  return result;
}

/** Explicit opt-in; never tick in tests. Runs once on startup AND each minute thereafter. */
export function startMaintenanceScheduler(
  options: {
    enabled?: boolean;
    nodeEnv?: string;
    intervalMs?: number;
    execute?: () => Promise<unknown>;
    schedule?: (fn: () => void, ms: number) => ReturnType<typeof setInterval>;
  } = {},
) {
  const enabled = options.enabled ?? env.CRON_ENABLED;
  const nodeEnv = options.nodeEnv ?? env.NODE_ENV;

  if (!enabled || nodeEnv === "test") {
    console.info(
      "[maintenance] disabled (CRON_ENABLED=false or NODE_ENV=test)",
    );
    return () => {};
  }

  let busy = false,
    stopped = false;
  const tick = async () => {
    if (busy || stopped) return;
    busy = true;
    try {
      const result = await (options.execute ?? runScheduledMaintenance)();
      console.info("[maintenance] cycle completed", result);
    } catch (err) {
      console.error("[maintenance] cycle failed", err);
    } finally {
      busy = false;
    }
  };

  const timer = (options.schedule ?? setInterval)(() => {
    void tick();
  }, options.intervalMs ?? 60_000);
  console.info(
    "[maintenance] enabled; first cycle starting now, next each minute",
  );

  void tick();

  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
