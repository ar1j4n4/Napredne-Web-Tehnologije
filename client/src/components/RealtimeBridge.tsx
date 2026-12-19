import { useEffect } from "react";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { connectSocket, disconnectSocket } from "../app/socket";
import { socketConnected, socketDisconnected, socketError, orderChanged, notificationChanged, resetRealtime } from "../features/realtimeSlice";
import { api } from "../app/api";
import { showToast } from "../lib/toast";
import { localizeStatusText } from "../lib/order-status";
import type { Notification } from "../types";

/** One socket per authenticated session; every reconnect invalidates REST-backed lists. */
export default function RealtimeBridge() {
  const dispatch=useAppDispatch();
  const token=useAppSelector(s=>s.auth.token);
  const id=useAppSelector(s=>s.auth.user?.id);
  const role = useAppSelector(state => state.auth.user?.role);

  useEffect(()=>{
    if(!token || !id){disconnectSocket();dispatch(resetRealtime());return;}
    const socket=connectSocket(token);
    const onConnect=()=>dispatch(socketConnected());
    const onDisconnect=()=>dispatch(socketDisconnected());
    const onError=()=>dispatch(socketError());
    const onOrder=()=>dispatch(orderChanged());
    const shown = new Set<string>();

    const onNotification = () => {
  dispatch(notificationChanged());

  if (role !== "CUSTOMER") return;

  void api<{
    items: Notification[];
  }>("/notifications?page=1&limit=10")
    .then(result => {
      const notification = result.items.find(
        item =>
          item.channel === "IN_APP" &&
          !item.readAt
      );

      if (!notification || shown.has(notification.id)) {
        return;
      }

      shown.add(notification.id);

      const message = localizeStatusText(
        notification.message
      );

      showToast(
        message,
        notification.type === "ORDER_NO_SHOW"
          ? "error"
          : "info"
      );
    })
    .catch(() => {
      // Spremljene obavijesti ostaju dostupne
      // na stranici Obavijesti.
    });
};

    socket.on("connect",onConnect);
    socket.on("disconnect",onDisconnect);
    socket.on("connect_error",onError);
    socket.on("order:updated",onOrder);
    socket.on("slots:changed", onOrder);
    socket.on("notification:new",onNotification);
    // Pages re-fetch authoritative REST data after a reconnect or an event.
    if(socket.connected) onConnect();
    return ()=>{
      socket.off("connect",onConnect);
      socket.off("disconnect",onDisconnect);
      socket.off("connect_error",onError);
      socket.off("order:updated",onOrder);
      socket.off("slots:changed", onOrder);
      socket.off("notification:new",onNotification);
      disconnectSocket();
    };
  },[token,id,dispatch]);
  return null;
}
