"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { errorMessage } from "@/lib/api";

interface AsyncState<T> {
  data: T | null;
  error: string | null;
  requestKey: string | null;
  requestVersion: number;
}

export function useApiData<T>(key: string, loader: () => Promise<T>) {
  const loaderRef = useRef(loader);
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<AsyncState<T>>({
    data: null,
    error: null,
    requestKey: null,
    requestVersion: -1,
  });

  useEffect(() => {
    loaderRef.current = loader;
  });

  useEffect(() => {
    let active = true;

    loaderRef
      .current()
      .then((data) => {
        if (active) {
          setState({ data, error: null, requestKey: key, requestVersion: version });
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setState((previous) => ({
            data: previous.data,
            error: errorMessage(error),
            requestKey: key,
            requestVersion: version,
          }));
        }
      });

    return () => {
      active = false;
    };
  }, [key, version]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);
  const isCurrentRequest =
    state.requestKey === key && state.requestVersion === version;

  return {
    data: state.data,
    error: isCurrentRequest ? state.error : null,
    loading: !isCurrentRequest,
    reload,
  };
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const run = useCallback(
    async (action: () => Promise<void>, successMessage?: string) => {
      setBusy(true);
      setError(null);
      setSuccess(null);
      try {
        await action();
        if (successMessage) setSuccess(successMessage);
        return true;
      } catch (actionError) {
        setError(errorMessage(actionError));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const reset = useCallback(() => {
    setError(null);
    setSuccess(null);
  }, []);

  return { busy, error, success, run, reset, setError, setSuccess };
}
