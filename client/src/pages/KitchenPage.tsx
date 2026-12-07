import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../app/api";
import { useAppSelector } from "../app/hooks";
import { LatestRequest } from "../lib/latest-request";
import type { Order, OrderStatus } from "../types";
type KitchenOrder=Order&{user:{id:string;name:string}};
const nextStatus=(status:OrderStatus):OrderStatus|null=>
  status==="CONFIRMED"?"PREPARING":status==="PREPARING"?"READY":status==="READY"?"PICKED_UP":null;
const explain=(error:unknown)=>error instanceof ApiError?error.message:"Nije moguće izvršiti zahtjev.";
export default function KitchenPage(){
  const revision=useAppSelector(s=>s.realtime.orderRevision);
  const connected=useAppSelector(s=>s.realtime.connected);
  const userId=useAppSelector(s=>s.auth.user?.id);
  const currentUser=useRef(userId);currentUser.current=userId;
  const guard=useRef(new LatestRequest());
  const controller=useRef<AbortController|null>(null);
  const [orders,setOrders]=useState<KitchenOrder[]>([]);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  const [busyOrderId,setBusyOrderId]=useState<string|null>(null);
  const invalidate=useCallback(()=>{guard.current.invalidate();controller.current?.abort();},[]);
  const refresh=useCallback(async()=>{
    controller.current?.abort();const abort=new AbortController();controller.current=abort;
    const latest=guard.current.begin();const requestUser=userId;setLoading(true);setError("");
    try{
      const result=await api<KitchenOrder[]>("/kitchen/orders",{signal:abort.signal});
      if(latest()&&currentUser.current===requestUser&&!abort.signal.aborted)setOrders(result);
    }catch(e){if(latest()&&currentUser.current===requestUser&&!abort.signal.aborted)setError(explain(e));}
    finally{if(latest()&&currentUser.current===requestUser&&!abort.signal.aborted)setLoading(false);}
  },[userId]);
  useEffect(()=>{
    setOrders([]);void refresh();
    return ()=>invalidate();
  },[revision,userId,refresh,invalidate]);
  async function advance(orderId:string,status:OrderStatus){
    const actingUser=userId;
    invalidate();setBusyOrderId(orderId);setError("");
    try{
      await api<KitchenOrder>(`/kitchen/orders/${orderId}/status`,{method:"PATCH",body:JSON.stringify({status})});
      if(currentUser.current===actingUser)await refresh();
    }catch(e){if(currentUser.current===actingUser)setError(explain(e));}
    finally{if(currentUser.current===actingUser)setBusyOrderId(null);}
  }
  return <section className="panel"><h1>Kuhinjski red</h1>
    <p className="muted">{connected?"Real-time ažuriranje; status je u PostgreSQL.":"Real-time veza nije dostupna; upotrijebite ručno osvježavanje."}</p>
    {error&&<p className="error" role="alert">{error}</p>}
    {loading&&<p>Učitavanje kuhinjskih narudžbi…</p>}
    {!loading&&orders.length===0&&<p>Trenutačno nema aktivnih narudžbi.</p>}
    <div className="table-wrap"><table><thead><tr><th>Korisnik</th><th>Stavke</th><th>Termin</th><th>Status</th><th>Akcija</th></tr></thead>
      <tbody>{orders.map(order=>{const next=nextStatus(order.status);return <tr key={order.id}>
        <td>{order.user.name}</td><td>{order.items.map(i=>`${i.mealNameSnapshot} × ${i.quantity}`).join(", ")}</td>
        <td>{new Date(order.pickupSlot.startAt).toLocaleString("hr-HR",{timeZone:"Europe/Zagreb"})}</td><td>{order.status}</td>
        <td>{next&&<button type="button" disabled={busyOrderId!==null} onClick={()=>void advance(order.id,next)}>
          {busyOrderId===order.id?"Spremanje…":next}</button>}</td>
      </tr>;})}</tbody></table></div>
    <button className="secondary" type="button" disabled={loading||busyOrderId!==null} onClick={()=>void refresh()}>Osvježi</button>
  </section>;
}
