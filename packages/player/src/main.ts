import rrwebPlayer from "rrweb-player";
import "rrweb-player/dist/style.css";
import "./style.css";
import { REPORTS_URL, SUPABASE_HEADERS } from "./supabase-config";

interface NetworkEvent {
  timestamp: number;
  method: string;
  url: string;
  status: number;
  durationMs: number;
  requestHeaders: Record<string, string>;
  requestBody: string | null;
  responseBody: string | null;
}

interface ReplaySnapshot {
  capturedAt: number;
  rrwebEvents: unknown[];
  networkEvents: NetworkEvent[];
}

interface ReportRow {
  id: string;
  captured_at: string;
  received_at: string;
  page_url: string | null;
  error_message: string | null;
  user_agent: string | null;
}

interface ReportRowWithSnapshot extends ReportRow {
  snapshot: ReplaySnapshot;
}

const fileInput = document.getElementById("file-input") as HTMLInputElement;
const refreshBtn = document.getElementById("refresh-btn") as HTMLButtonElement;
const reportsListEl = document.getElementById("reports-list") as HTMLDivElement;
const dropzoneEl = document.getElementById("dropzone") as HTMLDivElement;
const dropzoneInput = document.getElementById("dropzone-input") as HTMLInputElement;
const playerHeaderEl = document.getElementById("player-header") as HTMLDivElement;
const playerErrorEl = document.getElementById("player-error") as HTMLDivElement;
const playerUrlEl = document.getElementById("player-url") as HTMLSpanElement;
const playerTimeEl = document.getElementById("player-time") as HTMLSpanElement;
const playerAgentEl = document.getElementById("player-agent") as HTMLSpanElement;
const playerNetworkCountEl = document.getElementById("player-network-count") as HTMLSpanElement;
const playerViewEl = document.getElementById("player-view") as HTMLDivElement;
const networkEl = document.getElementById("network") as HTMLDivElement;

let selectedId: string | null = null;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function handleFile(file: File): Promise<void> {
  let snapshot: ReplaySnapshot;
  try {
    const text = await file.text();
    snapshot = JSON.parse(text);
  } catch {
    alert("Dosya okunamadı: geçerli bir Hata Yakalayıcı JSON kaydı değil.");
    return;
  }
  selectedId = null;
  renderActiveSelection();
  showPlayer(snapshot, {
    page_url: file.name,
    error_message: null,
    user_agent: null,
    received_at: new Date(snapshot.capturedAt).toISOString(),
  });
}

fileInput.addEventListener("change", () => {
  const file = fileInput.files?.[0];
  if (file) handleFile(file);
});

dropzoneInput.addEventListener("change", () => {
  const file = dropzoneInput.files?.[0];
  if (file) handleFile(file);
});

dropzoneEl.addEventListener("click", () => dropzoneInput.click());

dropzoneEl.addEventListener("dragover", (event) => {
  event.preventDefault();
  dropzoneEl.classList.add("border-amber-600", "text-amber-500");
});

dropzoneEl.addEventListener("dragleave", () => {
  dropzoneEl.classList.remove("border-amber-600", "text-amber-500");
});

dropzoneEl.addEventListener("drop", (event) => {
  event.preventDefault();
  dropzoneEl.classList.remove("border-amber-600", "text-amber-500");
  const file = event.dataTransfer?.files[0];
  if (file) handleFile(file);
});

refreshBtn.addEventListener("click", () => loadReportsList());

document.getElementById("theme-btn")?.addEventListener("click", () => {
  document.documentElement.classList.toggle("dark");
});

const infoBtn = document.getElementById("info-btn") as HTMLButtonElement;
const infoOverlay = document.getElementById("info-overlay") as HTMLDivElement;
const infoPanel = document.getElementById("info-panel") as HTMLDivElement;
const infoCloseBtn = document.getElementById("info-close-btn") as HTMLButtonElement;

function openInfo(): void {
  infoOverlay.classList.remove("hidden");
  infoOverlay.classList.add("flex");
}

function closeInfo(): void {
  infoOverlay.classList.add("hidden");
  infoOverlay.classList.remove("flex");
}

infoBtn.addEventListener("click", openInfo);
infoCloseBtn.addEventListener("click", closeInfo);

infoOverlay.addEventListener("click", (event) => {
  if (!infoPanel.contains(event.target as Node)) closeInfo();
});

async function loadReportsList(): Promise<void> {
  try {
    const res = await fetch(
      `${REPORTS_URL}?select=id,captured_at,received_at,page_url,error_message,user_agent&order=received_at.desc&limit=50`,
      { headers: SUPABASE_HEADERS },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows: ReportRow[] = await res.json();
    renderReportsList(rows);
  } catch (err) {
    reportsListEl.innerHTML = `<p class="p-6 text-sm text-rose-600 dark:text-rose-400">Raporlar yüklenemedi: ${String(err)}</p>`;
  }
}

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "şimdi";
  if (minutes < 60) return `${minutes}dk önce`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}sa önce`;
  return `${Math.floor(hours / 24)}g önce`;
}

function pathOf(url: string | null): string {
  if (!url) return "(bilinmeyen sayfa)";
  try {
    return new URL(url).pathname || "/";
  } catch {
    return url;
  }
}

function parseBrowser(userAgent: string | null): string {
  if (!userAgent) return "bilinmeyen tarayıcı";
  const browser = /Edg\//.test(userAgent)
    ? "Edge"
    : /Chrome\//.test(userAgent)
      ? "Chrome"
      : /Firefox\//.test(userAgent)
        ? "Firefox"
        : /Safari\//.test(userAgent)
          ? "Safari"
          : "bilinmeyen tarayıcı";
  const os = /Windows/.test(userAgent)
    ? "Windows"
    : /Mac OS/.test(userAgent)
      ? "macOS"
      : /Android/.test(userAgent)
        ? "Android"
        : /iPhone|iPad/.test(userAgent)
          ? "iOS"
          : /Linux/.test(userAgent)
            ? "Linux"
            : "";
  return os ? `${browser} · ${os}` : browser;
}

function renderReportsList(rows: ReportRow[]): void {
  if (!rows.length) {
    reportsListEl.innerHTML = `
      <div class="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-neutral-500 dark:text-neutral-600">
        <p class="text-sm">Henüz gelen bir hata raporu yok.</p>
      </div>`;
    return;
  }

  reportsListEl.innerHTML = "";
  for (const row of rows) {
    const item = document.createElement("button");
    item.dataset.id = row.id;
    item.className =
      "block w-full border-b border-neutral-100 px-4 py-3 text-left transition hover:bg-neutral-100 dark:border-neutral-900 dark:hover:bg-neutral-800/60 data-[active=true]:bg-amber-600/10 data-[active=true]:border-l-2 data-[active=true]:border-l-amber-600 data-[active=true]:pl-[14px]";
    item.innerHTML = `
      <div class="flex items-start gap-1.5">
        <span class="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500"></span>
        <span class="truncate text-sm font-medium text-neutral-800 dark:text-neutral-200">${escapeHtml(row.error_message ?? "(hata mesajı yok)")}</span>
      </div>
      <div class="mt-1 flex items-center gap-2 pl-3 text-xs text-neutral-500">
        <span class="truncate font-mono">${escapeHtml(pathOf(row.page_url))}</span>
        <span class="shrink-0">&middot;</span>
        <span class="shrink-0">${timeAgo(row.received_at)}</span>
      </div>
    `;
    item.addEventListener("click", () => {
      selectedId = row.id;
      renderActiveSelection();
      loadReport(row.id);
    });
    reportsListEl.appendChild(item);
  }
  renderActiveSelection();
}

function renderActiveSelection(): void {
  for (const el of reportsListEl.querySelectorAll<HTMLButtonElement>("[data-id]")) {
    if (el.dataset.id === selectedId) {
      el.dataset.active = "true";
    } else {
      delete el.dataset.active;
    }
  }
}

async function loadReport(id: string): Promise<void> {
  try {
    const res = await fetch(
      `${REPORTS_URL}?id=eq.${id}&select=id,captured_at,received_at,page_url,error_message,user_agent,snapshot`,
      { headers: SUPABASE_HEADERS },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows: ReportRowWithSnapshot[] = await res.json();
    const row = rows[0];
    if (!row) return;

    showPlayer(row.snapshot, row);
  } catch (err) {
    alert(`Rapor yüklenemedi: ${String(err)}`);
  }
}

function showPlayer(snapshot: ReplaySnapshot, meta: Omit<ReportRow, "id" | "captured_at">): void {
  playerErrorEl.textContent = meta.error_message ?? "(hata mesajı yok, elle yüklendi)";
  playerUrlEl.textContent = meta.page_url ?? "";
  playerTimeEl.textContent = new Date(meta.received_at).toLocaleString();
  playerAgentEl.textContent = parseBrowser(meta.user_agent);
  playerNetworkCountEl.textContent = `${snapshot.networkEvents.length} network çağrısı`;

  dropzoneEl.classList.add("hidden");
  playerHeaderEl.classList.remove("hidden");
  playerHeaderEl.classList.add("flex");
  playerViewEl.classList.remove("hidden");
  playerViewEl.classList.add("flex");
  playerViewEl.innerHTML = "";

  requestAnimationFrame(() => {
    const CONTROLLER_HEIGHT = 64;
    const MIN_SIZE = 240;
    const maxWidth = Math.max(playerViewEl.clientWidth - 48, MIN_SIZE);
    const maxHeight = Math.max(playerViewEl.clientHeight - 48 - CONTROLLER_HEIGHT, MIN_SIZE);
    let width = maxWidth;
    let height = Math.round((width * 9) / 16);
    if (height > maxHeight) {
      height = maxHeight;
      width = Math.round((height * 16) / 9);
    }

    new rrwebPlayer({
      target: playerViewEl,
      props: {
        events: snapshot.rrwebEvents,
        autoPlay: false,
        width,
        height: height + CONTROLLER_HEIGHT,
      },
    });
  });

  renderNetworkLog(snapshot.networkEvents);
}

const METHOD_COLORS: Record<string, string> = {
  GET: "bg-sky-500/15 text-sky-400",
  POST: "bg-emerald-500/15 text-emerald-400",
  PUT: "bg-amber-500/15 text-amber-400",
  PATCH: "bg-amber-500/15 text-amber-400",
  DELETE: "bg-rose-500/15 text-rose-400",
};

function renderNetworkLog(events: NetworkEvent[]): void {
  networkEl.innerHTML = "";
  if (!events.length) {
    networkEl.innerHTML = `<p class="py-6 text-center text-neutral-500 dark:text-neutral-600">Bu kayıtta network çağrısı yok.</p>`;
    return;
  }

  for (const event of events) {
    const entry = document.createElement("div");
    entry.className = "mb-2 rounded-lg border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-900";
    const methodClass = METHOD_COLORS[event.method] ?? "bg-neutral-700/30 text-neutral-500 dark:text-neutral-300";
    const statusClass = event.status >= 400 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400";
    entry.innerHTML = `
      <div class="flex items-center gap-2">
        <span class="rounded px-1.5 py-0.5 text-xs font-semibold ${methodClass}">${escapeHtml(event.method)}</span>
        <span class="truncate font-mono text-xs text-neutral-700 dark:text-neutral-300" title="${escapeHtml(event.url)}">${escapeHtml(event.url)}</span>
      </div>
      <div class="mt-1 text-xs ${statusClass}">
        ${event.status} <span class="text-neutral-400 dark:text-neutral-600">&middot;</span> <span class="text-neutral-500">${event.durationMs.toFixed(0)}ms</span>
      </div>
    `;
    networkEl.appendChild(entry);
  }
}

loadReportsList();
