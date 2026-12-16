import { ReplayRecorder } from "@hata-yakalayici/recorder";
import "./style.css";
import { REPORT_UPLOAD_URL, REPORT_UPLOAD_HEADERS } from "./supabase-config";

const recorder = new ReplayRecorder({ bufferSeconds: 30 });
recorder.start();
recorder.captureOnError({ uploadUrl: REPORT_UPLOAD_URL, uploadHeaders: REPORT_UPLOAD_HEADERS });

const log = document.getElementById("log") as HTMLParagraphElement;

document.getElementById("fetch-btn")?.addEventListener("click", () => {
  fetch("/api/user").catch(() => undefined);
  log.textContent = "/api/user çağrıldı.";
});

document.getElementById("error-btn")?.addEventListener("click", () => {
  // @ts-expect-error kasten tanımsız bir fonksiyonu çağırıp hata tetikliyoruz
  nonExistentFunction();
});

document.getElementById("download-btn")?.addEventListener("click", () => {
  recorder.downloadSnapshot();
  log.textContent = "Snapshot indirildi.";
});

document.getElementById("theme-btn")?.addEventListener("click", () => {
  document.documentElement.classList.toggle("dark");
});
