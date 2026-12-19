import { io, type Socket } from "socket.io-client";
import { API_URL } from "./api";

let instance: Socket | null = null;
let currentToken: string | null = null;

export function connectSocket(token: string) {
  if(instance && currentToken === token) return instance;
  disconnectSocket();
  currentToken = token;
  instance = io(API_URL,{auth:{token},transports:["websocket","polling"],reconnection:true});
  return instance;
}

export function disconnectSocket() {
  instance?.removeAllListeners();
  instance?.disconnect();
  instance=null;
  currentToken=null;
}
