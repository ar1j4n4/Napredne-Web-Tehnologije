import { useEffect } from "react";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { connectSocket, disconnectSocket } from "../app/socket";
import { socketConnected, socketDisconnected, socketError, orderChanged, notificationChanged, resetRealtime } from "../features/realtimeSlice";
/** One socket per authenticated session; every reconnect invalidates REST-backed lists. */
export default function RealtimeBridge() {
  const dispatch=useAppDispatch();
  const token=useAppSelector(s=>s.auth.token);
  const id=useAppSelector(s=>s.auth.user?.id);
  useEffect(()=>{
    if(!token || !id){disconnectSocket();dispatch(resetRealtime());return;}
    const socket=connectSocket(token);
    const onConnect=()=>dispatch(socketConnected());
    const onDisconnect=()=>dispatch(socketDisconnected());
    const onError=()=>dispatch(socketError());
    const onOrder=()=>dispatch(orderChanged());
    const onNotification=()=>dispatch(notificationChanged());
    socket.on("connect",onConnect);
    socket.on("disconnect",onDisconnect);
    socket.on("connect_error",onError);
    socket.on("order:updated",onOrder);
    socket.on("notification:new",onNotification);
    // Pages re-fetch authoritative REST data after a reconnect or an event.
    if(socket.connected) onConnect();
    return ()=>{
      socket.off("connect",onConnect);socket.off("disconnect",onDisconnect);socket.off("connect_error",onError);
      socket.off("order:updated",onOrder);socket.off("notification:new",onNotification);
      disconnectSocket();
    };
  },[token,id,dispatch]);
  return null;
}
