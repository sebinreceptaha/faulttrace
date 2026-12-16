import { record } from "rrweb";
import { EventType, type eventWithTime } from "@rrweb/types";
import { patchFetchAndXHR, type NetworkEvent } from "./network";

export interface ReplaySnapshot {
  capturedAt: number;
  rrwebEvents: eventWithTime[];
  networkEvents: NetworkEvent[];
}

export interface ReplayRecorderOptions {
  bufferSeconds?: number;
}

export class ReplayRecorder {
  private readonly bufferMs: number;
  private rrwebEvents: eventWithTime[] = [];
  private networkEvents: NetworkEvent[] = [];
  private stopRecording: (() => void) | undefined;
  private stopNetworkPatch: (() => void) | undefined;
  private hasAutoCaptured = false;

  constructor(options: ReplayRecorderOptions = {}) {
    this.bufferMs = (options.bufferSeconds ?? 30) * 1000;
  }

  start(): void {
    this.stopRecording = record({
      emit: (event) => {
        this.rrwebEvents.push(event);
        this.trim();
      },
      maskAllInputs: true,
      checkoutEveryNms: 10_000,
    });

    this.stopNetworkPatch = patchFetchAndXHR((event) => {
      this.networkEvents.push(event);
      this.trim();
    });
  }

  stop(): void {
    this.stopRecording?.();
    this.stopNetworkPatch?.();
  }

  getSnapshot(): ReplaySnapshot {
    return {
      capturedAt: Date.now(),
      rrwebEvents: [...this.rrwebEvents],
      networkEvents: [...this.networkEvents],
    };
  }

  downloadSnapshot(filename = `hata-yakalayici-${Date.now()}.json`): void {
    const blob = new Blob([JSON.stringify(this.getSnapshot())], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  sendSnapshot(uploadUrl: string, headers: Record<string, string> = {}, errorMessage?: string): void {
    const snapshot = this.getSnapshot();
    const body = JSON.stringify({
      captured_at: new Date(snapshot.capturedAt).toISOString(),
      page_url: location.href,
      error_message: errorMessage ?? null,
      user_agent: navigator.userAgent,
      snapshot,
    });

    if (!Object.keys(headers).length && navigator.sendBeacon) {
      navigator.sendBeacon(uploadUrl, new Blob([body], { type: "application/json" }));
      return;
    }

    // No keepalive: Chromium caps keepalive fetch bodies at ~64KB, which a
    // 30-second rrweb recording regularly exceeds. The page stays open after
    // a JS error (no navigation), so a plain fetch has time to complete.
    fetch(uploadUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body,
    }).catch(() => undefined);
  }

  captureOnError(options: { uploadUrl?: string; uploadHeaders?: Record<string, string> } = {}): void {
    const captureOnce = (errorMessage: string) => {
      if (this.hasAutoCaptured) return;
      this.hasAutoCaptured = true;
      if (options.uploadUrl) {
        this.sendSnapshot(options.uploadUrl, options.uploadHeaders, errorMessage);
      } else {
        this.downloadSnapshot();
      }
    };
    window.addEventListener("error", (event) => captureOnce(event.message));
    window.addEventListener("unhandledrejection", (event) => captureOnce(`Unhandled rejection: ${String(event.reason)}`));
  }

  private trim(): void {
    const cutoff = Date.now() - this.bufferMs;

    // Replay needs to start with a FullSnapshot, so only cut at the latest
    // full-snapshot boundary at or before the cutoff, never in between.
    let cutIndex = 0;
    for (let i = 0; i < this.rrwebEvents.length; i++) {
      const event = this.rrwebEvents[i];
      if (event.timestamp >= cutoff) break;
      if (event.type === EventType.FullSnapshot) cutIndex = i;
    }
    if (cutIndex > 0) this.rrwebEvents = this.rrwebEvents.slice(cutIndex);

    while (this.networkEvents.length && this.networkEvents[0].timestamp < cutoff) {
      this.networkEvents.shift();
    }
  }
}
