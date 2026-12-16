import { redactHeaders, redactJsonBody } from "./redact";

export interface NetworkEvent {
  timestamp: number;
  method: string;
  url: string;
  status: number;
  durationMs: number;
  requestHeaders: Record<string, string>;
  requestBody: string | null;
  responseBody: string | null;
}

export function patchFetchAndXHR(onEvent: (event: NetworkEvent) => void): () => void {
  const originalFetch = window.fetch;
  window.fetch = async (...args: Parameters<typeof fetch>) => {
    const start = performance.now();
    const [input, init] = args;
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? "GET";
    const headers = headersToRecord(init?.headers);
    const requestBody = init?.body && typeof init.body === "string" ? redactJsonBody(init.body) : null;

    const response = await originalFetch(...args);
    const clone = response.clone();
    let responseBody: string | null = null;
    try {
      responseBody = redactJsonBody(await clone.text());
    } catch {
      responseBody = null;
    }

    onEvent({
      timestamp: Date.now(),
      method,
      url,
      status: response.status,
      durationMs: performance.now() - start,
      requestHeaders: redactHeaders(headers),
      requestBody,
      responseBody,
    });

    return response;
  };

  const OriginalXHR = window.XMLHttpRequest;
  class PatchedXHR extends OriginalXHR {
    private _method = "GET";
    private _url = "";
    private _start = 0;
    private _requestHeaders: Record<string, string> = {};

    open(method: string, url: string | URL, ...rest: unknown[]) {
      this._method = method;
      this._url = url.toString();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (super.open as (...args: unknown[]) => void)(method, url, ...rest);
    }

    setRequestHeader(name: string, value: string) {
      this._requestHeaders[name] = value;
      return super.setRequestHeader(name, value);
    }

    send(body?: Document | XMLHttpRequestBodyInit | null) {
      this._start = performance.now();
      this.addEventListener("loadend", () => {
        onEvent({
          timestamp: Date.now(),
          method: this._method,
          url: this._url,
          status: this.status,
          durationMs: performance.now() - this._start,
          requestHeaders: redactHeaders(this._requestHeaders),
          requestBody: typeof body === "string" ? redactJsonBody(body) : null,
          responseBody: typeof this.responseText === "string" ? redactJsonBody(this.responseText) : null,
        });
      });
      return super.send(body);
    }
  }
  window.XMLHttpRequest = PatchedXHR;

  return () => {
    window.fetch = originalFetch;
    window.XMLHttpRequest = OriginalXHR;
  };
}

function headersToRecord(headers: HeadersInit | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!headers) return result;
  if (headers instanceof Headers) {
    headers.forEach((value, key) => (result[key] = value));
  } else if (Array.isArray(headers)) {
    for (const [key, value] of headers) result[key] = value;
  } else {
    Object.assign(result, headers);
  }
  return result;
}
