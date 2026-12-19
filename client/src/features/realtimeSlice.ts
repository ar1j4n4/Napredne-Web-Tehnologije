import { createSlice } from "@reduxjs/toolkit";

const slice=createSlice({
 name:"realtime",
 initialState:{connected:false,revision:0,orderRevision:0,notificationRevision:0,error:null as string|null},
 reducers:{
  socketConnected(state){state.connected=true;state.error=null;state.revision++;state.orderRevision++;state.notificationRevision++;},
  socketDisconnected(state){state.connected=false;},
  socketError(state){state.connected=false;state.error="Real-time veza trenutačno nije dostupna. Prikaz je moguće osvježiti.";},
  orderChanged(state){state.revision++;state.orderRevision++;},
  notificationChanged(state){state.revision++;state.notificationRevision++;},
  resetRealtime(state){state.connected=false;state.error=null;state.revision=0;state.orderRevision=0;state.notificationRevision=0;}
 }
});

export const {socketConnected,socketDisconnected,socketError,orderChanged,notificationChanged,resetRealtime}=slice.actions;
export default slice.reducer;
