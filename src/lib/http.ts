export type JsonpOptions = {
  timeoutMs?: number;
  callbackParam?: string;
};

export function jsonp<T>(url: string, options: JsonpOptions = {}): Promise<T> {
  const { timeoutMs = 10000, callbackParam = "callback" } = options;
  return new Promise<T>((resolve, reject) => {
    const callbackName = `__mr_jsonp_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const script = document.createElement("script");
    const sep = url.includes("?") ? "&" : "?";
    const src = `${url}${sep}${encodeURIComponent(callbackParam)}=${encodeURIComponent(callbackName)}`;

    const cleanup = () => {
      delete (window as unknown as Record<string, unknown>)[callbackName];
      script.remove();
      window.clearTimeout(timer);
    };

    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error("Request timed out."));
    }, timeoutMs);

    (window as unknown as Record<string, unknown>)[callbackName] = (data: T) => {
      cleanup();
      resolve(data);
    };

    script.onerror = () => {
      cleanup();
      reject(new Error("Could not reach the service."));
    };
    script.src = src;
    document.body.appendChild(script);
  });
}

export async function fetchJsonDirect<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal, headers: { Accept: "application/json" } });
  if (!response.ok) {
    const err = new Error(`Request failed (${response.status}).`);
    (err as Error & { status?: number }).status = response.status;
    throw err;
  }
  return (await response.json()) as T;
}
