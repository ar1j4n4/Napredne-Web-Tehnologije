import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { restoreSession, signIn, signOut, signUp } from "./auth/authSlice";
import type { Meal } from "../types";

export type CartLine = {
  mealId: string;
  name: string;
  quantity: number;
  availablePortions: number;
};

const STORAGE_KEY = "mealsync_cart";

function readCart(): CartLine[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((line): line is CartLine =>
      !!line && typeof line === "object" &&
      typeof line.mealId === "string" && typeof line.name === "string" &&
      Number.isInteger(line.quantity) && line.quantity >= 1 && line.quantity <= 20 &&
      Number.isInteger(line.availablePortions) && line.availablePortions >= 1
    );
  } catch {
    return [];
  }
}

function saveCart(items: CartLine[]) {
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); }
  catch { /* Košarica i dalje radi u memoriji ako je storage onemogućen. */ }
}

function resetCart(state: { items: CartLine[] }) {
  state.items = [];
  try { window.localStorage.removeItem(STORAGE_KEY); }
  catch { /* Storage nije dostupan. */ }
}

const cartSlice = createSlice({
  name: "cart",
  initialState: { items: readCart() },
  reducers: {
    addMeal(state, action: PayloadAction<Meal>) {
      const meal = action.payload;
      if (meal.availablePortions < 1) return;
      const limit = Math.min(20, meal.availablePortions);
      const item = state.items.find((line) => line.mealId === meal.id);
      if (item) {
        item.availablePortions = meal.availablePortions;
        item.quantity = Math.min(item.quantity + 1, limit);
      } else {
        state.items.push({
          mealId: meal.id,
          name: meal.name,
          quantity: 1,
          availablePortions: meal.availablePortions,
        });
      }
      saveCart(state.items);
    },
    setQuantity(state, action: PayloadAction<{ mealId: string; quantity: number }>) {
      const item = state.items.find((line) => line.mealId === action.payload.mealId);
      if (!item || !Number.isFinite(action.payload.quantity)) return;
      const limit = Math.max(1, Math.min(20, item.availablePortions));
      item.quantity = Math.max(1, Math.min(Math.trunc(action.payload.quantity), limit));
      saveCart(state.items);
    },
    remove(state, action: PayloadAction<string>) {
      state.items = state.items.filter((line) => line.mealId !== action.payload);
      saveCart(state.items);
    },
    clear(state) { resetCart(state); },
  },
  extraReducers(builder) {
    builder
      .addCase(signOut, resetCart)
      .addCase(signIn.fulfilled, resetCart)
      .addCase(signUp.fulfilled, resetCart)
      .addCase(restoreSession.rejected, (state, action) => {
        if (action.payload?.unauthorized) resetCart(state);
      });
  },
});

export const { addMeal, setQuantity, remove, clear } = cartSlice.actions;
export default cartSlice.reducer;
