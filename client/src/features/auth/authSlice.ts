import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import { ApiError } from "../../app/api";
import type { RootState } from "../../app/store";
import { fetchProfile, login, register, saveProfile } from "./authApi";
import {
  AUTH_TOKEN_KEY,
  type AuthFailure,
  type AuthResponse,
  type AuthUser,
  type Credentials,
  type ProfileUpdate,
  type RegistrationData,
} from "./types";

type SessionStatus = "checking" | "authenticated" | "anonymous" | "error";
type AuthState = {
  token: string | null;
  user: AuthUser | null;
  status: SessionStatus;
  restoring: boolean;
  loading: boolean;
  savingProfile: boolean;
  error: string | null;
};

function readToken() {
  try { return window.localStorage.getItem(AUTH_TOKEN_KEY); }
  catch { return null; }
}

function persistToken(token: string | null) {
  try {
    if (token) window.localStorage.setItem(AUTH_TOKEN_KEY, token);
    else window.localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // The in-memory session remains available if browser storage is disabled.
  }
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Došlo je do neočekivane pogreške.";
}

export const signIn = createAsyncThunk<AuthResponse, Credentials, { rejectValue: string }>(
  "auth/signIn",
  async (credentials, { rejectWithValue }) => {
    try { return await login(credentials); }
    catch (error) { return rejectWithValue(errorMessage(error)); }
  }
);

export const signUp = createAsyncThunk<AuthResponse, RegistrationData, { rejectValue: string }>(
  "auth/signUp",
  async (data, { rejectWithValue }) => {
    try { return await register(data); }
    catch (error) { return rejectWithValue(errorMessage(error)); }
  }
);

export const restoreSession = createAsyncThunk<
  AuthUser,
  void,
  { state: RootState; rejectValue: AuthFailure }
>(
  "auth/restoreSession",
  async (_, { rejectWithValue }) => {
    const token = readToken();
    if (!token) return rejectWithValue({ message: "Sesija nije pronađena.", unauthorized: true });
    try { return await fetchProfile(token); }
    catch (error) {
      return rejectWithValue({
        message: errorMessage(error),
        unauthorized: error instanceof ApiError && error.status === 401,
      });
    }
  },
  {
    condition: (_, { getState }) => {
      const auth = getState().auth;
      return Boolean(auth.token) && (auth.status === "checking" || auth.status === "error") && !auth.restoring;
    },
  }
);

export const updateProfile = createAsyncThunk<
  AuthUser,
  ProfileUpdate,
  { state: RootState; rejectValue: string }
>("auth/updateProfile", async (data, { getState, rejectWithValue }) => {
  const token = getState().auth.token;
  if (!token) return rejectWithValue("Prijava je istekla. Prijavite se ponovno.");
  try { return await saveProfile(token, data); }
  catch (error) { return rejectWithValue(errorMessage(error)); }
});

const storedToken = readToken();
const initialState: AuthState = {
  token: storedToken,
  user: null,
  status: storedToken ? "checking" : "anonymous",
  restoring: false,
  loading: false,
  savingProfile: false,
  error: null,
};

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    signOut(state) {
      state.token = null;
      state.user = null;
      state.status = "anonymous";
      state.restoring = false;
      state.loading = false;
      state.error = null;
      persistToken(null);
    },
    clearAuthError(state) { state.error = null; },
  },
  extraReducers(builder) {
    builder
      .addCase(signIn.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(signIn.fulfilled, (state, action) => {
        state.loading = false;
        state.token = action.payload.token;
        state.user = action.payload.user;
        state.status = "authenticated";
        persistToken(action.payload.token);
      })
      .addCase(signIn.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload ?? "Prijava nije uspjela.";
      })
      .addCase(signUp.pending, (state) => { state.loading = true; state.error = null; })
      .addCase(signUp.fulfilled, (state, action) => {
        state.loading = false;
        state.token = action.payload.token;
        state.user = action.payload.user;
        state.status = "authenticated";
        persistToken(action.payload.token);
      })
      .addCase(signUp.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload ?? "Registracija nije uspjela.";
      })
      .addCase(restoreSession.pending, (state) => {
        state.restoring = true;
        state.status = "checking";
        state.error = null;
      })
      .addCase(restoreSession.fulfilled, (state, action) => {
        state.restoring = false;
        state.user = action.payload;
        state.status = "authenticated";
      })
      .addCase(restoreSession.rejected, (state, action) => {
        state.restoring = false;
        const failure = action.payload;
        state.error = failure?.message ?? "Sesiju nije moguće obnoviti.";
        if (failure?.unauthorized) {
          state.token = null;
          state.user = null;
          state.status = "anonymous";
          persistToken(null);
        } else state.status = "error";
      })
      .addCase(updateProfile.pending, (state) => { state.savingProfile = true; state.error = null; })
      .addCase(updateProfile.fulfilled, (state, action) => {
        state.savingProfile = false;
        state.user = action.payload;
      })
      .addCase(updateProfile.rejected, (state, action) => {
        state.savingProfile = false;
        state.error = action.payload ?? "Profil nije moguće spremiti.";
      });
  },
});

export const { signOut, clearAuthError } = authSlice.actions;
export default authSlice.reducer;
