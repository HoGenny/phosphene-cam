import "./style.css";
import { createDemoScene } from "./demo";
import {
  boxMean,
  buildGrid,
  integral,
  luminance,
  makeSprite,
  normalize,
  quantize,
  sobel,
  type Grid,
  type Layout,
  type Mode,
  type Shape,
  type Tint,
} from "./phosphene";

/* ---------- settings ---------- */

type Settings = {
  n: number;
  layout: Layout;
  shape: Shape;
  mode: Mode;
  levels: number;
  invert: boolean;
  size: number;
  blur: number;
  persistence: number;
  tint: Tint;
  dropout: number;
  sizeVar: number;
  displace: number;
};

const DEFAULTS: Settings = {
  n: 378,
  layout: "hex",
  shape: "rect",
  mode: "edges",
  levels: 6,
  invert: false,
  size: 0.9,
  blur: 0.5,
  persistence: 0.3,
  tint: "amber",
  dropout: 0,
  sizeVar: 0,
  displace: 0,
};

const CHOICES: Partial<Record<keyof Settings, readonly string[]>> = {
  layout: ["hex", "square"],
  shape: ["rect", "circle"],
  mode: ["intensity", "edges"],
  tint: ["white", "amber"],
};

const PRESETS: Record<string, Partial<Settings>> = {
  // Argus II: 60 electrodes in a 6 × 10 square grid
  argus: { n: 60, layout: "square", shape: "rect" },
  // PRIMA: 378 pixels on a hexagonal chip
  prima: { n: 378, layout: "hex", shape: "rect" },
  "1000": { n: 1000, layout: "hex" },
  "4096": { n: 4096, layout: "hex" },
};

const N_MIN = 16;
const N_MAX = 4096;
const toN = (t: number) => Math.round(N_MIN * Math.pow(N_MAX / N_MIN, t));
const toT = (n: number) => Math.log(n / N_MIN) / Math.log(N_MAX / N_MIN);

/** Settings live in the URL query so a configuration can be shared as a link. */
function readUrl(): Settings {
  const s = { ...DEFAULTS };
  const q = new URLSearchParams(location.search);
  for (const key of Object.keys(DEFAULTS) as (keyof Settings)[]) {
    const raw = q.get(key);
    if (raw === null) continue;
    const def = DEFAULTS[key];
    if (typeof def === "number") {
      const v = Number(raw);
      if (Number.isFinite(v)) (s[key] as number) = v;
    } else if (typeof def === "boolean") {
      (s[key] as boolean) = raw === "1";
    } else if (CHOICES[key]?.includes(raw)) {
      (s[key] as string) = raw;
    }
  }
  s.n = Math.round(Math.min(N_MAX, Math.max(N_MIN, s.n)));
  s.levels = Math.round(Math.min(10, Math.max(2, s.levels)));
  return s;
}

function writeUrl(s: Settings) {
  const q = new URLSearchParams();
  for (const key of Object.keys(DEFAULTS) as (keyof Settings)[]) {
    if (s[key] === DEFAULTS[key]) continue;
    const v = s[key];
    q.set(key, typeof v === "boolean" ? (v ? "1" : "0") : String(v));
  }
  const qs = q.toString();
  history.replaceState(null, "", qs ? `?${qs}` : location.pathname);
}

let settings = readUrl();

/* ---------- DOM ---------- */

const $ = <T extends Element>(sel: string) => document.querySelector<T>(sel)!;
const inputCanvas = $<HTMLCanvasElement>("#input");
const outputCanvas = $<HTMLCanvasElement>("#output");
const inputCtx = inputCanvas.getContext("2d")!;
const outputCtx = outputCanvas.getContext("2d")!;
const nSlider = $<HTMLInputElement>("#n");
const statusEl = $<HTMLElement>("#status");

const fmt: Partial<Record<keyof Settings, (v: number) => string>> = {
  levels: (v) => String(v),
  size: (v) => `${v.toFixed(2)}×`,
  blur: (v) => `${Math.round(v * 100)}%`,
  persistence: (v) => `${Math.round(v * 100)}%`,
  dropout: (v) => `${Math.round(v * 100)}%`,
  sizeVar: (v) => `${Math.round(v * 100)}%`,
  displace: (v) => `${Math.round(v * 100)}%`,
};

function fillTrack(el: HTMLInputElement) {
  const min = Number(el.min);
  const max = Number(el.max);
  el.style.setProperty("--p", `${((Number(el.value) - min) / (max - min)) * 100}%`);
}

function syncControls() {
  nSlider.value = String(toT(settings.n));
  $("#n-out").textContent = settings.n.toLocaleString("en-US");
  $("#count").textContent = settings.n.toLocaleString("en-US");
  document.querySelectorAll<HTMLInputElement>("[data-key]").forEach((el) => {
    const key = el.dataset.key as keyof Settings;
    const v = settings[key];
    if (el.type === "radio") el.checked = el.value === v;
    else if (el.type === "checkbox") el.checked = v as boolean;
    else el.value = String(v);
  });
  // filled part of each slider track
  document.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach(fillTrack);
  document.querySelectorAll<HTMLOutputElement>("output[data-for]").forEach((el) => {
    const key = el.dataset.for as keyof Settings;
    el.textContent = fmt[key]?.(settings[key] as number) ?? String(settings[key]);
  });
  document.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((b) => {
    const p = PRESETS[b.dataset.preset!];
    const on = (Object.keys(p) as (keyof Settings)[]).every((k) => settings[k] === p[k]);
    b.setAttribute("aria-pressed", String(on));
  });
}

let urlTimer = 0;
function update(patch: Partial<Settings>) {
  const before = settings;
  settings = { ...settings, ...patch };
  if (before.n !== settings.n || before.layout !== settings.layout || before.shape !== settings.shape) gridDirty = true;
  if (before.blur !== settings.blur || before.tint !== settings.tint) sprite = makeSprite(settings.blur, settings.tint);
  syncControls();
  clearTimeout(urlTimer);
  urlTimer = window.setTimeout(() => writeUrl(settings), 250);
}

nSlider.addEventListener("input", () => update({ n: toN(Number(nSlider.value)) }));
document.querySelectorAll<HTMLInputElement>("[data-key]").forEach((el) => {
  el.addEventListener("input", () => {
    const key = el.dataset.key as keyof Settings;
    if (el.type === "radio") update({ [key]: el.value });
    else if (el.type === "checkbox") update({ [key]: el.checked });
    else update({ [key]: Number(el.value) });
  });
});
document.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((b) =>
  b.addEventListener("click", () => update(PRESETS[b.dataset.preset!])),
);
$("#reset").addEventListener("click", () => update(DEFAULTS));

function setStatus(text: string) {
  statusEl.textContent = text;
}

/* ---------- sources ---------- */

type Source = { el: CanvasImageSource; w: number; h: number; mirror: boolean; kind: "demo" | "camera" | "file" };

const demo = createDemoScene();
const video = document.createElement("video");
video.muted = true;
video.playsInline = true;
let stream: MediaStream | null = null;
let fileUrl: string | null = null;
let source: Source | null = null;

function stopMedia() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.pause();
  video.srcObject = null;
  video.removeAttribute("src");
  if (fileUrl) URL.revokeObjectURL(fileUrl);
  fileUrl = null;
}

function setSource(s: Source) {
  source = s;
  document.documentElement.style.setProperty("--aspect", `${s.w} / ${s.h}`);
  resizeProcessing(s.w, s.h);
  document.querySelectorAll<HTMLButtonElement>("[data-source]").forEach((b) =>
    b.setAttribute("aria-pressed", String(b.dataset.source === s.kind)),
  );
}

function useDemo() {
  stopMedia();
  setStatus("");
  setSource({ el: demo.canvas, w: demo.canvas.width, h: demo.canvas.height, mirror: false, kind: "demo" });
}

async function useCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    setStatus("This browser cannot open a camera here. Camera access needs HTTPS or localhost.");
    return;
  }
  setStatus("Waiting for camera permission…");
  let next: MediaStream;
  try {
    next = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  } catch (err) {
    setStatus(`Could not open the camera (${(err as Error).name}). Showing the demo scene instead.`);
    return;
  }
  stopMedia();
  stream = next;
  video.srcObject = stream;
  await video.play();
  // a front camera is shown mirrored, like a mirror; a rear camera is not
  const facing = stream.getVideoTracks()[0]?.getSettings().facingMode;
  setStatus("");
  setSource({ el: video, w: video.videoWidth, h: video.videoHeight, mirror: facing !== "environment", kind: "camera" });
}

async function useFile(file: File) {
  if (file.type.startsWith("image/")) {
    try {
      const bitmap = await createImageBitmap(file);
      stopMedia();
      setStatus("");
      setSource({ el: bitmap, w: bitmap.width, h: bitmap.height, mirror: false, kind: "file" });
    } catch {
      setStatus("Could not read that image.");
    }
    return;
  }
  stopMedia();
  fileUrl = URL.createObjectURL(file);
  video.src = fileUrl;
  video.loop = true;
  try {
    await video.play();
    setStatus("");
    setSource({ el: video, w: video.videoWidth, h: video.videoHeight, mirror: false, kind: "file" });
  } catch {
    setStatus("Could not play that video.");
    useDemo();
  }
}

document.querySelectorAll<HTMLButtonElement>("[data-source]").forEach((b) =>
  b.addEventListener("click", () => (b.dataset.source === "camera" ? useCamera() : useDemo())),
);
$<HTMLInputElement>("#file").addEventListener("change", (e) => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) useFile(file);
  input.value = "";
});

/* ---------- processing buffers ---------- */

// The image is analysed at a small fixed width; electrodes only need coarse samples.
const PROC_W = 192;
const procCanvas = document.createElement("canvas");
const procCtx = procCanvas.getContext("2d", { willReadFrequently: true })!;
let procW = 0;
let procH = 0;
let lum = new Float32Array(0);
let feature = new Float32Array(0);
let table = new Float64Array(0);

function resizeProcessing(w: number, h: number) {
  procW = PROC_W;
  procH = Math.max(1, Math.round((PROC_W * h) / w));
  procCanvas.width = procW;
  procCanvas.height = procH;
  lum = new Float32Array(procW * procH);
  feature = new Float32Array(procW * procH);
  table = new Float64Array((procW + 1) * (procH + 1));
}

/* ---------- output canvas and grid ---------- */

let view = { w: 0, h: 0, dpr: 1 };
let grid: Grid | null = null;
let gridDirty = true;
let level = new Float32Array(0);
let sample = new Float32Array(0);
let sprite = makeSprite(settings.blur, settings.tint);

new ResizeObserver(([entry]) => {
  const { width, height } = entry.contentRect;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  view = { w: width, h: height, dpr };
  outputCanvas.width = Math.max(1, Math.round(width * dpr));
  outputCanvas.height = Math.max(1, Math.round(height * dpr));
  gridDirty = true;
}).observe(outputCanvas);

let inset = { w: 0, h: 0, dpr: 1 };
new ResizeObserver(([entry]) => {
  const { width, height } = entry.contentRect;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  inset = { w: width, h: height, dpr };
  inputCanvas.width = Math.max(1, Math.round(width * dpr));
  inputCanvas.height = Math.max(1, Math.round(height * dpr));
}).observe(inputCanvas);

const insetEl = $<HTMLElement>("#inset");
const toggleInput = $<HTMLButtonElement>("#toggle-input");
toggleInput.addEventListener("click", () => {
  const show = insetEl.hidden;
  insetEl.hidden = !show;
  toggleInput.setAttribute("aria-pressed", String(show));
  toggleInput.textContent = show ? "Hide input" : "Show input";
});

function ensureGrid() {
  if (!gridDirty && grid) return grid;
  grid = buildGrid(view.w, view.h, settings.n, settings.layout, settings.shape);
  level = new Float32Array(grid.n);
  sample = new Float32Array(grid.n);
  gridDirty = false;
  return grid;
}

/* ---------- frame ---------- */

function drawSource(ctx: CanvasRenderingContext2D, s: Source, w: number, h: number) {
  ctx.save();
  if (s.mirror) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(s.el, 0, 0, w, h);
  ctx.restore();
}

function render(g: Grid) {
  const ctx = outputCtx;
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, view.w, view.h);
  ctx.globalCompositeOperation = "lighter";

  const base = g.spacing * settings.size;
  const { dropout, sizeVar, displace } = settings;
  for (let i = 0; i < g.n; i++) {
    const r0 = g.r[i * 3];
    const r1 = g.r[i * 3 + 1];
    const r2 = g.r[i * 3 + 2];
    if (r0 < dropout) continue;
    const v = level[i];
    if (v < 0.02) continue;
    const d = base * (1 + sizeVar * (r1 - 0.5) * 1.6);
    // each phosphene appears a fixed offset away from where its electrode samples the scene
    const angle = r2 * Math.PI * 2;
    const dist = g.spacing * displace * 0.9 * ((r2 * 7.31) % 1);
    const x = g.x[i] + Math.cos(angle) * dist;
    const y = g.y[i] + Math.sin(angle) * dist;
    ctx.globalAlpha = v;
    ctx.drawImage(sprite, x - d / 2, y - d / 2, d, d);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

let last = performance.now();
let fps = 0;
let fpsShown = 0;

function frame(now: number) {
  requestAnimationFrame(frame);
  const s = source;
  if (!s || view.w < 2) return;

  if (s.kind === "demo") demo.draw(now);
  if (s.el === video) {
    if (video.readyState < 2) return;
    if (video.videoWidth !== s.w || video.videoHeight !== s.h) {
      setSource({ ...s, w: video.videoWidth, h: video.videoHeight });
      return;
    }
  }

  // 1. analyse a small copy of the frame
  drawSource(procCtx, s, procW, procH);
  luminance(procCtx.getImageData(0, 0, procW, procH).data, lum);
  if (settings.mode === "edges") sobel(lum, procW, procH, feature);
  else {
    feature.set(lum);
    normalize(feature);
  }
  if (settings.invert) for (let i = 0; i < feature.length; i++) feature[i] = 1 - feature[i];
  integral(feature, procW, procH, table);

  // 2. each electrode averages the patch it covers, quantised and smoothed over time
  const g = ensureGrid();
  const k = procW / g.w;
  const radius = Math.max(0.5, g.spacing * 0.5 * k);
  const keep = settings.persistence;
  let peak = 0;
  for (let i = 0; i < g.n; i++) {
    sample[i] = boxMean(table, procW, procH, g.x[i] * k, g.y[i] * k, radius);
    if (sample[i] > peak) peak = sample[i];
  }
  // thin edges shrink when averaged over a large patch, so scale the strongest electrode to full brightness
  const gain = settings.mode === "edges" && !settings.invert ? 1 / Math.max(peak, 0.08) : 1;
  for (let i = 0; i < g.n; i++) {
    const v = quantize(sample[i] * gain, settings.levels);
    level[i] = keep * level[i] + (1 - keep) * v;
  }

  // 3. draw
  render(g);
  if (!insetEl.hidden && inset.w > 1) {
    inputCtx.setTransform(inset.dpr, 0, 0, inset.dpr, 0, 0);
    drawSource(inputCtx, s, inset.w, inset.h);
  }

  const dt = now - last;
  last = now;
  fps = fps ? fps * 0.9 + (1000 / Math.max(dt, 1)) * 0.1 : 60;
  if (now - fpsShown > 500) {
    $("#fps").textContent = String(Math.round(fps));
    fpsShown = now;
  }
}

/* ---------- actions ---------- */

$("#snapshot").addEventListener("click", () => {
  outputCanvas.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `phosphenes-${settings.n}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
});

$("#copy-link").addEventListener("click", async () => {
  writeUrl(settings);
  try {
    await navigator.clipboard.writeText(location.href);
    setStatus("Link copied.");
  } catch {
    setStatus(location.href);
  }
  setTimeout(() => statusEl.textContent === "Link copied." && setStatus(""), 2000);
});

syncControls();
useDemo();
requestAnimationFrame(frame);
