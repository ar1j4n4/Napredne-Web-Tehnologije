import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { restoreSession, signIn, signOut, signUp } from "./auth/authSlice";
import type { Meal } from "../types";
import { canAddMeal, parseStoredCart } from "../lib/cart-rules";

export type CartLine = {
  mealId: string;
  name: string;
  menuDate: string;
  quantity: number;
  availablePortions: number;
  imageUrl?: string | null;
};

const STORAGE_KEY = "mealsync_cart";

function readCart(): CartLine[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    return parseStoredCart(value);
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
      const menuDate = String(meal.menuDate).slice(0, 10);
      if (meal.availablePortions < 1 || !canAddMeal(state.items, menuDate)) return;
      const limit = Math.min(20, meal.availablePortions);
      const item = state.items.find((line) => line.mealId === meal.id);
      if (item) {
        item.availablePortions = meal.availablePortions;
        item.menuDate = menuDate;
        item.imageUrl = meal.imageUrl;
        item.quantity = Math.min(item.quantity + 1, limit);
      } else {
        state.items.push({
          mealId: meal.id,
          name: meal.name,
          menuDate,
          quantity: 1,
          availablePortions: meal.availablePortions,
          imageUrl: meal.imageUrl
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
