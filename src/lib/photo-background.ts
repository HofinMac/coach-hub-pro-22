/**
 * Profile photo backgrounds: cut the person out of a (square, cropped) photo on the
 * device with MediaPipe's selfie segmenter and put them on a chosen background.
 * The photo never leaves the device until the finished image is saved.
 */
import type { ImageSegmenter } from "@mediapipe/tasks-vision";

// Keep in sync with the installed @mediapipe/tasks-vision version.
const WASM_BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm";
const MODEL = "/models/selfie_segmenter.tflite";
const SIZE = 512;

type Painter = (ctx: CanvasRenderingContext2D, size: number) => void;

const solid = (color: string): Painter => (ctx, s) => { ctx.fillStyle = color; ctx.fillRect(0, 0, s, s); };
const gradient = (from: string, to: string): Painter => (ctx, s) => {
  const g = ctx.createLinearGradient(0, 0, s, s);
  g.addColorStop(0, from);
  g.addColorStop(1, to);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
};
const hazard: Painter = (ctx, s) => {
  ctx.fillStyle = "#121314";
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = "#FF6B1A";
  ctx.lineWidth = s / 16;
  for (let x = -s; x < 2 * s; x += s / 8) {
    ctx.beginPath();
    ctx.moveTo(x, s);
    ctx.lineTo(x + s, 0);
    ctx.stroke();
  }
};

export const PHOTO_BACKGROUNDS = [
  { id: "sand", label: "Písková", look: "studio", css: "#E9E2D3", paint: solid("#E9E2D3") },
  { id: "mint", label: "Mátová", look: "studio", css: "#DCEFE9", paint: solid("#DCEFE9") },
  { id: "lime", label: "Limetková", look: "studio", css: "#C9F04A", paint: solid("#C9F04A") },
  { id: "peach", label: "Broskvová", look: "studio", css: "#F6D9C9", paint: solid("#F6D9C9") },
  { id: "teal", label: "Tyrkysová", look: "studio", css: "linear-gradient(135deg,#1FA396,#0B4F49)", paint: gradient("#1FA396", "#0B4F49") },
  { id: "forest", label: "Lesní", look: "studio", css: "linear-gradient(135deg,#0D6E66,#13201D)", paint: gradient("#0D6E66", "#13201D") },
  { id: "concrete", label: "Beton", look: "iron", css: "#ECEBE7", paint: solid("#ECEBE7") },
  { id: "orange", label: "Oranžová", look: "iron", css: "#FF6B1A", paint: solid("#FF6B1A") },
  { id: "amber", label: "Jantarová", look: "iron", css: "#FFB020", paint: solid("#FFB020") },
  { id: "steel", label: "Ocel", look: "iron", css: "linear-gradient(135deg,#5D6066,#232427)", paint: gradient("#5D6066", "#232427") },
  { id: "graphite", label: "Grafit", look: "iron", css: "#232427", paint: solid("#232427") },
  { id: "hazard", label: "Šrafování", look: "iron", css: "repeating-linear-gradient(-45deg,#FF6B1A 0 6px,#121314 6px 12px)", paint: hazard },
] as const;

export type PhotoBackgroundId = (typeof PHOTO_BACKGROUNDS)[number]["id"];

let segmenter: Promise<ImageSegmenter> | null = null;

function getSegmenter() {
  segmenter ??= (async () => {
    const { FilesetResolver, ImageSegmenter } = await import("@mediapipe/tasks-vision");
    const fileset = await FilesetResolver.forVisionTasks(WASM_BASE);
    return ImageSegmenter.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL, delegate: "CPU" },
      runningMode: "IMAGE",
      outputCategoryMask: false,
      outputConfidenceMasks: true,
    });
  })().catch(err => {
    segmenter = null; // allow a retry (e.g. after going back online)
    throw err;
  });
  return segmenter;
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Obrázek se nepodařilo načíst"));
    img.src = src;
  });
}

function canvas() {
  const c = document.createElement("canvas");
  c.width = c.height = SIZE;
  return c;
}

/** The photo with everything but the person transparent (same size as the output). */
export async function cutOutPerson(src: string): Promise<HTMLCanvasElement> {
  const [img, seg] = await Promise.all([loadImage(src), getSegmenter()]);
  const person = canvas();
  const ctx = person.getContext("2d")!;
  ctx.drawImage(img, 0, 0, SIZE, SIZE);

  const result = seg.segment(person);
  try {
    const mask = result.confidenceMasks?.[0];
    if (!mask) throw new Error("Postavu na fotce se nepodařilo najít");
    const conf = mask.getAsFloat32Array();
    const pixels = ctx.getImageData(0, 0, SIZE, SIZE);
    for (let i = 0; i < conf.length; i++) {
      // Soft edge: fully transparent below 0.3 confidence, fully opaque above 0.7.
      const t = Math.min(1, Math.max(0, (conf[i] - 0.3) / 0.4));
      pixels.data[i * 4 + 3] = Math.round(255 * t * t * (3 - 2 * t));
    }
    ctx.putImageData(pixels, 0, 0);
  } finally {
    result.close();
  }
  return person;
}

/** Final square avatar photo: the cut-out person on the chosen background, as JPEG. */
export function composeOnBackground(person: HTMLCanvasElement, background: PhotoBackgroundId) {
  const out = canvas();
  const ctx = out.getContext("2d")!;
  PHOTO_BACKGROUNDS.find(b => b.id === background)!.paint(ctx, SIZE);
  ctx.drawImage(person, 0, 0);
  return out.toDataURL("image/jpeg", 0.9);
}
