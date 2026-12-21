const configured = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "");
export const API_URL = configured || (import.meta.env.PROD ? window.location.origin : "http://localhost:4000");

export class ApiError extends Error {
  constructor(public code: string, message: string, public status: number) {
    super(message);
  }
}

type ApiRequestOptions = Omit<RequestInit, "body"> & {
  body?: unknown;
  token?: string | null;
};

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { body, token, headers: suppliedHeaders, ...requestOptions } = options;
  const headers = new Headers(suppliedHeaders);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  try {
    const response = await fetch(`${API_URL}${path}`, {
      ...requestOptions,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      throw new ApiError(
        data?.error?.code ?? "HTTP_ERROR",
        data?.error?.message ?? "Zahtjev nije uspio.",
        response.status
      );
    }
    return data as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError("NETWORK_ERROR", "Nije moguće povezati se s poslužiteljem.", 0);
  }
}

export function apiGet<T>(path: string, token?: string | null): Promise<T> {
  return apiRequest<T>(path, { method: "GET", token });
}

export function apiPost<T>(path: string, body: unknown): Promise<T> {
  return apiRequest<T>(path, { method: "POST", body });
}

export function apiPatch<T>(path: string, body: unknown, token: string): Promise<T> {
  return apiRequest<T>(path, { method: "PATCH", body, token });
}

// Customer i manager API koriste Tinov postojeći token i isti API adapter.
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const { body, ...rest } = options;
  const token = window.localStorage.getItem("mealsync.auth.token");
  try {
    return await apiRequest<T>("/api" + path, {
      ...rest,
      token,
      ...(body == null ? {} : { body: typeof body === "string" ? JSON.parse(body) : body }),
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401 && token &&
      window.localStorage.getItem("mealsync.auth.token") === token) {
      window.localStorage.removeItem("mealsync.auth.token");
      window.localStorage.removeItem("mealsync_cart");
      if (window.location.pathname !== "/login") window.location.replace("/login");
    }
    throw error;
  }
}

export async function uploadMealJpeg(
  mealId: string,
  file: File
): Promise<{ imageUrl: string }> {
  const token = window.localStorage.getItem(
    "mealsync.auth.token"
  );

  let response: Response;

  try {
    response = await fetch(
      `${API_URL}/api/manager/meals/${encodeURIComponent(mealId)}/image`,
      {
        method: "PUT",

        headers: {
          Authorization: `Bearer ${token ?? ""}`,
          "Content-Type": "image/jpeg",
        },

        body: file,
      }
    );
  } catch {
    throw new ApiError(
      "NETWORK_ERROR",
      "Prijenos slike nije uspio.",
      0
    );
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiError(
      data?.error?.code ?? "UPLOAD_ERROR",
      data?.error?.message ?? "Prijenos slike nije uspio.",
      response.status
    );
  }

  return data as { imageUrl: string };
}