import { emitToUser,emitToKitchen,emitToManagers } from "../sockets/realtime.js";
import { env } from "../config/env.js";
import { runMaintenance } from "./maintenance.js";
/** Runs one maintenance cycle; only committed changes trigger real-time messages. */
export async function runScheduledMaintenance(now = new Date()) {
 const result=await runMaintenance(now);
 for(const changed of result.changed){
  emitToUser(changed.userId,"order:updated",{id:changed.id,status:changed.status});
  emitToUser(changed.userId,"notification:new",{orderId:changed.id});
  emitToKitchen("order:updated",{id:changed.id,status:changed.status});
 }
 if(result.closedSlots>0)emitToManagers("slots:changed",{reason:"maintenance"});
 return result;
}

export function startMaintenanceScheduler() {
 if (!env.CRON_ENABLED || env.NODE_ENV === "test") return () => {};
 // A plain bounded interval avoids an extra dependency. Each tick is idempotent in the database.
 let busy=false;
 const handle=setInterval(async()=>{
  if(busy)return;busy=true;
  try { const result=await runScheduledMaintenance();if(result.noShows||result.closedSlots) console.info("[maintenance]",result.noShows,result.closedSlots); }
  catch(err) { console.error("[maintenance]",err); }
  finally { busy=false; }
 },60_000);
 return ()=>clearInterval(handle);
}
