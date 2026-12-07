import { env } from "../config/env.js";
import { runMaintenance } from "./maintenance.js";
export function startMaintenanceScheduler() {
 if (!env.CRON_ENABLED || env.NODE_ENV === "test") return () => {};
 // A plain bounded interval avoids an extra dependency. Each tick is idempotent in the database.
 let busy=false;
 const handle=setInterval(async()=>{
  if(busy)return;busy=true;
  try { const result=await runMaintenance();if(result.noShows||result.closedSlots) console.info("[maintenance]",result.noShows,result.closedSlots); }
  catch(err) { console.error("[maintenance]",err); }
  finally { busy=false; }
 },60_000);
 return ()=>clearInterval(handle);
}
