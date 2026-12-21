import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, apiRequest, ApiError } from "../app/api";
import type { PaginationMeta } from "../components/PageControls";

export type PageResult<T> = {
  items: T[];
  meta: PaginationMeta;
  date?: string;
};

type Options = {
  revision?: number;
  identity?: string;
  public?: boolean;
};

export function usePagedList<T>(path: string, options: Options = {}) {
  const [params, setParams] = useSearchParams();

  const query = params.toString();

  const [response, setResponse] = useState<{
    identity?: string;
    value: PageResult<T>;
  } | null>(null);

  const data = response && response.identity === options.identity ? response.value : null;

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");

  const [refresh, setRefresh] = useState(0);

  const reload = useCallback(() => {
    setRefresh((value) => value + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    setLoading(true);
    setError("");

    const suffix = query ? `?${query}` : "";

    const url = options.public ? `/api${path}${suffix}` : `${path}${suffix}`;

    const request = options.public
      ? apiRequest<PageResult<T>>(url, {
          signal: controller.signal,
        })
      : api<PageResult<T>>(url, {
          signal: controller.signal,
        });

    void request
      .then((result) => {
        if (!controller.signal.aborted) {
          setResponse({
            identity: options.identity,
            value: result,
          });
        }
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            caught instanceof ApiError
              ? caught.message
              : "Nije moguće učitati podatke.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [
    path,
    query,
    options.public,
    options.revision,
    options.identity,
    refresh,
  ]);

  const setField = useCallback(
    (key: string, value: string) => {
      setParams((previous) => {
        const next = new URLSearchParams(previous);

        if (value) {
          next.set(key, value);
        } else {
          next.delete(key);
        }

        if (key !== "page") {
          next.delete("page");
        }

        return next;
      }, {
        replace: key !== "page",
        preventScrollReset: true,
      });
    },
    [setParams]
  );

  const meta: PaginationMeta = data?.meta ?? {
    page: Number(params.get("page") ?? 1),
    limit: 10,
    total: 0,
    pages: 0,
  };

  return {
    data,
    items: data?.items ?? [],
    meta,
    params,
    loading,
    error,
    reload,
    setField,
  };
}
