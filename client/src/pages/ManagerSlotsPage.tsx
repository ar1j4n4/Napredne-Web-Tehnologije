import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "../app/api";
import { businessDate, nextBusinessDate, zagrebLocalInput, zagrebLocalToInstant } from "../lib/business-time";
import type { PickupSlot } from "../types";
type SlotForm = {startAt:string;endAt:string;capacity:number;maxOrderSize:number;open:boolean};
const initial = ():SlotForm=>{
  const now=new Date();
  // Default tomorrow at Zagreb business hours, independent of browser timezone.
  const day=nextBusinessDate(businessDate(now));
  return {startAt:`${day}T11:00`,endAt:`${day}T11:30`,capacity:8,maxOrderSize:5,open:true};
};
function explain(error:unknown){return error instanceof ApiError?`${error.message} (${error.status})`:error instanceof Error?error.message:"Greška";}
function fromSlot(slot:PickupSlot):SlotForm{return {startAt:zagrebLocalInput(new Date(slot.startAt)),endAt:zagrebLocalInput(new Date(slot.endAt)),capacity:slot.capacity,maxOrderSize:slot.maxOrderSize,open:slot.open};}
export default function ManagerSlotsPage(){
  const [items,setItems]=useState<PickupSlot[]>([]);
  const [form,setForm]=useState<SlotForm>(initial);
  const [editingId,setEditingId]=useState<string|null>(null);
  const [error,setError]=useState("");
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);
  const editing=items.find(item=>item.id===editingId);
  const hasOrders=!!editing && editing.reservedOrders>0;
  function change<K extends keyof SlotForm>(key:K,value:SlotForm[K]){setForm(f=>({...f,[key]:value}));}
  async function load(){setItems(await api<PickupSlot[]>("/manager/slots"));}
  useEffect(()=>{void load().catch(e=>setError(explain(e)));},[]);
  async function run(operation:()=>Promise<unknown>){
    setBusy(true);setError("");setStatus("");
    try{await operation();await load();setStatus("Promjena termina je spremljena.");}
    catch(e){setError(explain(e));}
    finally{setBusy(false);}
  }
  function payload(value:SlotForm){
    return {...value,startAt:zagrebLocalToInstant(value.startAt).toISOString(),endAt:zagrebLocalToInstant(value.endAt).toISOString()};
  }
  function save(event:FormEvent){
    event.preventDefault();
    // Conversion deliberately rejects skipped/repeated DST wall times.
    let body:ReturnType<typeof payload>;
    try{body=payload(form);if(Date.parse(body.endAt)<=Date.parse(body.startAt))throw new Error("Kraj mora biti nakon početka.");}
    catch{setError("Neispravno ili dvosmisleno zagrebačko vrijeme (DST). Provjerite početak i kraj.");return;}
    void run(async()=>{
      await api(editingId?`/manager/slots/${editingId}`:"/manager/slots",{method:editingId?"PUT":"POST",body:JSON.stringify(body)});
      setEditingId(null);setForm(initial());
    });
  }
  function toggle(slot:PickupSlot){
    void run(()=>api(`/manager/slots/${slot.id}`,{method:"PUT",body:JSON.stringify({startAt:slot.startAt,endAt:slot.endAt,capacity:slot.capacity,maxOrderSize:slot.maxOrderSize,open:!slot.open})}));
  }
  function remove(slot:PickupSlot){
    if(!window.confirm("Trajno obrisati termin bez povijesti narudžbi?"))return;
    void run(async()=>{await api(`/manager/slots/${slot.id}`,{method:"DELETE"});if(editingId===slot.id){setEditingId(null);setForm(initial());}});
  }
  return <section className="panel"><h1>Pickup termini</h1>
    <p>Vrijeme se unosi u zoni Europe/Zagreb. Termin s poviješću narudžbi ne smije promijeniti vrijeme ili maksimalnu veličinu; backend provjerava i otkazane narudžbe.</p>
    {error&&<p className="error" role="alert">{error}</p>}{status&&<p role="status">{status}</p>}
    <form onSubmit={save}><h2>{editingId?"Uredi termin":"Dodaj termin"}</h2>
      <div className="split"><label>Početak<input type="datetime-local" required value={form.startAt} disabled={busy||hasOrders} onChange={e=>change("startAt",e.target.value)}/></label>
        <label>Kraj<input type="datetime-local" required value={form.endAt} disabled={busy||hasOrders} onChange={e=>change("endAt",e.target.value)}/></label></div>
      <div className="split"><label>Kapacitet<input type="number" min="1" max="500" required value={form.capacity} disabled={busy} onChange={e=>change("capacity",Number(e.target.value))}/></label>
        <label>Max porcija po narudžbi<input type="number" min="1" max="50" required value={form.maxOrderSize} disabled={busy||hasOrders} onChange={e=>change("maxOrderSize",Number(e.target.value))}/></label></div>
      <label>Otvoren <input type="checkbox" checked={form.open} disabled={busy} onChange={e=>change("open",e.target.checked)}/></label>
      <div className="toolbar"><button type="submit" disabled={busy}>{editingId?"Spremi termin":"Dodaj termin"}</button>
        {editingId&&<button type="button" className="secondary" disabled={busy} onClick={()=>{setEditingId(null);setForm(initial());}}>Odustani</button>}</div>
    </form>
    <div className="table-wrap"><table><thead><tr><th>Termin (Zagreb)</th><th>Rezervacije</th><th>Status</th><th>Akcije</th></tr></thead><tbody>
      {items.map(slot=><tr key={slot.id}><td>{new Date(slot.startAt).toLocaleString("hr-HR",{timeZone:"Europe/Zagreb"})}</td>
        <td>{slot.reservedOrders}/{slot.capacity}</td><td>{slot.open?"otvoren":"zatvoren"}</td>
        <td><div className="toolbar"><button type="button" disabled={busy} onClick={()=>{setEditingId(slot.id);setForm(fromSlot(slot));}}>Uredi</button>
          <button type="button" disabled={busy} onClick={()=>toggle(slot)}>{slot.open?"Zatvori":"Otvori"}</button>
          <button type="button" className="secondary" disabled={busy||slot.reservedOrders>0} onClick={()=>remove(slot)}>Obriši</button>
        </div></td></tr>)}
      </tbody></table></div>
  </section>;
}
