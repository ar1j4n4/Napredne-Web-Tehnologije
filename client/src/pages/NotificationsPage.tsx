import { useEffect, useState } from "react";
import { api, ApiError } from "../app/api";
import { useAppSelector } from "../app/hooks";
import type { Notification } from "../types";
type Response={items:Notification[];unread:number;meta:{page:number;limit:number;total:number;pages:number}};
export default function NotificationsPage(){
 const revision=useAppSelector(s=>s.realtime.notificationRevision);
 const [data,setData]=useState<Response|null>(null),[page,setPage]=useState(1),[err,setErr]=useState("");
 async function load(){try{setData(await api<Response>(`/notifications?page=${page}&limit=20`));setErr("");}
 catch(e){setErr(e instanceof ApiError?e.message:"Obavijesti nisu dostupne.");}}
 useEffect(()=>{void load();},[revision,page]);
 async function mark(id:string){try{await api(`/notifications/${id}/read`,{method:"PATCH"});await load();}
 catch(e){setErr(e instanceof ApiError?e.message:"Ažuriranje nije uspjelo.");}}
 async function markAll(){try{await api("/notifications/read-all",{method:"POST"});await load();}
 catch(e){setErr(e instanceof ApiError?e.message:"Ažuriranje nije uspjelo.");}}
 return <section className="panel"><h1>Obavijesti</h1><p>Nepročitano: {data?.unread??"…"}</p>
 <button onClick={()=>void markAll()} disabled={!data?.unread}>Označi sve pročitanima</button>
 {err&&<p className="error" role="alert">{err}</p>}{data?.items.map(n=><article className="meal-card" key={n.id}>
 <strong>{n.type.replaceAll("_"," ")}{!n.readAt?" • Novo":""}</strong><p>{n.message}</p><small>{new Date(n.createdAt).toLocaleString()}</small>
 {!n.readAt&&<button onClick={()=>void mark(n.id)}>Pročitano</button>}</article>)}
 {data?.items.length===0&&<p>Nema obavijesti.</p>}
 <div className="toolbar"><button disabled={page<=1} onClick={()=>setPage(page-1)}>Prethodna</button><span>{page} / {Math.max(1,data?.meta.pages??1)}</span>
 <button disabled={page>=(data?.meta.pages??1)} onClick={()=>setPage(page+1)}>Sljedeća</button></div></section>;
}
