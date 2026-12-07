import { configureStore } from "@reduxjs/toolkit";
import authReducer from "../features/auth/authSlice";
import cartReducer from "../features/cartSlice";
import realtimeReducer from "../features/realtimeSlice";

export const store = configureStore({
  reducer: { auth: authReducer, cart: cartReducer, realtime: realtimeReducer },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
