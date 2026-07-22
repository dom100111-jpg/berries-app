import type {
  StudioEditManifest,
  StudioPhotoAdjustments,
  StudioPhotoFilterId,
  StudioPhotoImageLayer,
  StudioPhotoLayer,
  StudioPhotoSettings,
  StudioProject,
} from "./StudioTypes";

export const PHOTO_FILTERS: Array<{
  id: StudioPhotoFilterId;
  label: string;
  swatch: string;
}> = [
  { id: "original", label: "Original", swatch: "#d4d4d8" },
  { id: "vivid", label: "Vivid", swatch: "#fb7185" },
  { id: "warm", label: "Warm", swatch: "#fb923c" },
  { id: "cool", label: "Cool", swatch: "#60a5fa" },
  { id: "mono", label: "Mono", swatch: "#a1a1aa" },
  { id: "noir", label: "Noir", swatch: "#27272a" },
  { id: "fade", label: "Fade", swatch: "#d6d3d1" },
  { id: "film", label: "Film", swatch: "#facc15" },
  { id: "sepia", label: "Sepia", swatch: "#a16207" },
  { id: "pastel", label: "Pastel", swatch: "#c4b5fd" },
];

export const STICKER_EMOJIS = [
  "✨", "❤️", "🔥", "🎉", "🌟", "😍", "😂", "🥰", "💯", "👏",
  "🌈", "🌸", "🦋", "🍓", "🍒", "🎀", "📌", "💡", "✅", "⭐",
  "🎵", "📷", "🎬", "🛍️", "📚", "🎓", "🏆", "💬", "🚀", "🌍",
];

export const BACKGROUND_COLORS = [
  "#000000",
  "#ffffff",
  "#111827",
  "#f8fafc",
  "#fee2e2",
  "#ffedd5",
  "#fef3c7",
  "#dcfce7",
  "#dbeafe",
  "#ede9fe",
  "#fce7f3",
  "#7c3aed",
];

export const LAYER_COLORS = [
  "#ffffff",
  "#111827",
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#06b6d4",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
];

export type StudioCollageLayout = {
  id: string;
  label: string;
  slots: Array<{ x: number; y: number; width: number; height: number }>;
};

export const COLLAGE_LAYOUTS: StudioCollageLayout[] = [
  {
    id: "single",
    label: "Single",
    slots: [{ x: 0.5, y: 0.5, width: 0.94, height: 0.94 }],
  },
  {
    id: "two-vertical",
    label: "2 Vertical",
    slots: [
      { x: 0.26, y: 0.5, width: 0.46, height: 0.94 },
      { x: 0.74, y: 0.5, width: 0.46, height: 0.94 },
    ],
  },
  {
    id: "two-horizontal",
    label: "2 Horizontal",
    slots: [
      { x: 0.5, y: 0.26, width: 0.94, height: 0.46 },
      { x: 0.5, y: 0.74, width: 0.94, height: 0.46 },
    ],
  },
  {
    id: "three-feature",
    label: "3 Feature",
    slots: [
      { x: 0.34, y: 0.5, width: 0.62, height: 0.94 },
      { x: 0.82, y: 0.26, width: 0.32, height: 0.46 },
      { x: 0.82, y: 0.74, width: 0.32, height: 0.46 },
    ],
  },
  {
    id: "four-grid",
    label: "4 Grid",
    slots: [
      { x: 0.26, y: 0.26, width: 0.46, height: 0.46 },
      { x: 0.74, y: 0.26, width: 0.46, height: 0.46 },
      { x: 0.26, y: 0.74, width: 0.46, height: 0.46 },
      { x: 0.74, y: 0.74, width: 0.46, height: 0.46 },
    ],
  },
];

export const DEFAULT_PHOTO_ADJUSTMENTS: StudioPhotoAdjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  exposure: 0,
  warmth: 0,
  tint: 0,
  highlights: 0,
  shadows: 0,
  fade: 0,
  blur: 0,
  sharpness: 0,
  vignette: 0,
};

export function createBasePhotoLayer(): StudioPhotoImageLayer {
  return {
    id: "base-photo",
    kind: "image",
    sourceUrl: null,
    sourceStoragePath: null,
    pixelWidth: null,
    pixelHeight: null,
    x: 0.5,
    y: 0.5,
    width: 1,
    height: 1,
    rotation: 0,
    opacity: 1,
    zIndex: 0,
    visible: true,
    locked: false,
    fit: "cover",
    flipX: false,
    flipY: false,
    filter: "original",
    adjustments: { ...DEFAULT_PHOTO_ADJUSTMENTS },
    mask: "none",
    borderColor: "#ffffff",
    borderWidth: 0,
    cornerRadius: 0.08,
  };
}

export function createDefaultPhotoSettings(): StudioPhotoSettings {
  return {
    filter: "original",
    adjustments: { ...DEFAULT_PHOTO_ADJUSTMENTS },
    background: {
      type: "solid",
      color: "#000000",
      blur: 18,
    },
    frame: {
      style: "none",
      color: "#ffffff",
      width: 12,
    },
    layers: [createBasePhotoLayer()],
  };
}

function normalizeLayer(raw: any, index: number): StudioPhotoLayer | null {
  if (!raw || typeof raw !== "object") return null;
  const base = {
    id: String(raw.id || `layer-${index}-${Date.now()}`),
    x: clampNumber(raw.x, 0.5, 0.02, 0.98),
    y: clampNumber(raw.y, 0.5, 0.02, 0.98),
    width: clampNumber(raw.width, 0.4, 0.03, 1.5),
    height: clampNumber(raw.height, 0.25, 0.03, 1.5),
    rotation: clampNumber(raw.rotation, 0, -360, 360),
    opacity: clampNumber(raw.opacity, 1, 0, 1),
    zIndex: Number.isFinite(Number(raw.zIndex)) ? Number(raw.zIndex) : index,
    visible: raw.visible !== false,
    locked: raw.locked === true,
  };

  if (raw.kind === "text") {
    return {
      ...base,
      kind: "text",
      text: String(raw.text || "Text"),
      color: String(raw.color || "#ffffff"),
      backgroundColor: String(raw.backgroundColor || "#000000"),
      backgroundOpacity: clampNumber(raw.backgroundOpacity, 0, 0, 1),
      fontFamily:
        raw.fontFamily === "serif" || raw.fontFamily === "mono"
          ? raw.fontFamily
          : "sans",
      fontWeight: raw.fontWeight === "normal" ? "normal" : "bold",
      fontStyle: raw.fontStyle === "italic" ? "italic" : "normal",
      fontSize: clampNumber(raw.fontSize, 42, 10, 180),
      align:
        raw.align === "left" || raw.align === "right" ? raw.align : "center",
      letterSpacing: clampNumber(raw.letterSpacing, 0, -4, 20),
      lineHeight: clampNumber(raw.lineHeight, 1.12, 0.8, 2),
    };
  }

  if (raw.kind === "shape") {
    return {
      ...base,
      kind: "shape",
      shape:
        raw.shape === "circle" ||
        raw.shape === "line" ||
        raw.shape === "triangle" ||
        raw.shape === "star" ||
        raw.shape === "heart"
          ? raw.shape
          : "rectangle",
      fillColor: String(raw.fillColor || "#ffffff"),
      strokeColor: String(raw.strokeColor || "#ffffff"),
      strokeWidth: clampNumber(raw.strokeWidth, 0, 0, 24),
      cornerRadius: clampNumber(raw.cornerRadius, 0.08, 0, 0.5),
    };
  }

  if (raw.kind === "sticker") {
    return {
      ...base,
      kind: "sticker",
      emoji: String(raw.emoji || "✨"),
      backgroundColor: String(raw.backgroundColor || "transparent"),
    };
  }

  if (raw.kind === "image" || raw.id === "base-photo") {
    return {
      ...base,
      kind: "image",
      sourceUrl: raw.sourceUrl ? String(raw.sourceUrl) : null,
      sourceStoragePath: raw.sourceStoragePath
        ? String(raw.sourceStoragePath)
        : null,
      pixelWidth: Number.isFinite(Number(raw.pixelWidth)) ? Number(raw.pixelWidth) : null,
      pixelHeight: Number.isFinite(Number(raw.pixelHeight)) ? Number(raw.pixelHeight) : null,
      fit: raw.fit === "contain" ? "contain" : "cover",
      flipX: raw.flipX === true,
      flipY: raw.flipY === true,
      filter: isFilter(raw.filter) ? raw.filter : undefined,
      adjustments:
        raw.adjustments && typeof raw.adjustments === "object"
          ? { ...DEFAULT_PHOTO_ADJUSTMENTS, ...raw.adjustments }
          : undefined,
      mask:
        raw.mask === "rounded" ||
        raw.mask === "circle" ||
        raw.mask === "squircle" ||
        raw.mask === "diamond"
          ? raw.mask
          : "none",
      borderColor: String(raw.borderColor || "#ffffff"),
      borderWidth: clampNumber(raw.borderWidth, 0, 0, 30),
      cornerRadius: clampNumber(raw.cornerRadius, 0.08, 0, 0.5),
    };
  }

  return null;
}

export function normalizePhotoManifest(
  project: Pick<StudioProject, "source_url" | "edit_manifest" | "width" | "height">
): StudioEditManifest {
  const source = project.edit_manifest || ({} as StudioEditManifest);
  const defaults = createDefaultPhotoSettings();
  const rawPhoto = source.photo || ({} as Partial<StudioPhotoSettings>);
  let layers = Array.isArray(rawPhoto.layers)
    ? rawPhoto.layers
        .map((layer, index) => normalizeLayer(layer, index))
        .filter(Boolean) as StudioPhotoLayer[]
    : [];

  if (!layers.some((layer) => layer.kind === "image" && layer.id === "base-photo")) {
    layers.unshift(createBasePhotoLayer());
  }
  layers = layers.map((layer) =>
    layer.kind === "image" && layer.id === "base-photo"
      ? {
          ...layer,
          pixelWidth: layer.pixelWidth || project.width || null,
          pixelHeight: layer.pixelHeight || project.height || null,
        }
      : layer
  );

  if (source.textOverlay?.text && !layers.some((layer) => layer.kind === "text")) {
    const old = source.textOverlay;
    layers.push({
      id: "legacy-text",
      kind: "text",
      text: old.text,
      x: old.x ?? 0.5,
      y: old.y ?? 0.82,
      width: 0.7,
      height: old.size === "large" ? 0.22 : 0.16,
      rotation: 0,
      opacity: 1,
      zIndex: layers.length + 1,
      visible: true,
      fontFamily: old.fontStyle === "serif" ? "serif" : old.fontStyle === "mono" ? "mono" : "sans",
      fontWeight: old.fontStyle === "regular" ? "normal" : "bold",
      fontStyle: "normal",
      fontSize: old.size === "large" ? 64 : old.size === "small" ? 28 : 44,
      color: old.color || "#ffffff",
      backgroundColor: "#000000",
      backgroundOpacity: old.background ? 0.55 : 0,
      align: old.align || "center",
      letterSpacing: 0,
      lineHeight: 1.12,
    });
  }

  if (Array.isArray(source.elements)) {
    for (const [index, old] of source.elements.entries()) {
      if (layers.some((layer) => layer.id === old.id)) continue;
      layers.push({
        id: old.id || `legacy-shape-${index}`,
        kind: "shape",
        shape:
          old.kind === "circle"
            ? "circle"
            : old.kind === "line"
              ? "line"
              : "rectangle",
        x: old.x,
        y: old.y,
        width: old.width,
        height: old.height,
        rotation: 0,
        opacity: 1,
        zIndex: layers.length + 1,
        visible: true,
        fillColor: old.kind === "line" ? "transparent" : old.color,
        strokeColor: old.color,
        strokeWidth: old.strokeWidth,
        cornerRadius: 0.08,
      });
    }
  }

  layers = layers
    .map((layer, index) => ({ ...layer, zIndex: Number.isFinite(layer.zIndex) ? layer.zIndex : index }))
    .sort((a, b) => a.zIndex - b.zIndex)
    .map((layer, index) => ({ ...layer, zIndex: index }));

  return {
    ...source,
    version: 2,
    photo: {
      filter: isFilter(rawPhoto.filter) ? rawPhoto.filter : defaults.filter,
      adjustments: {
        ...defaults.adjustments,
        ...(rawPhoto.adjustments || {}),
      },
      background: {
        ...defaults.background,
        ...(rawPhoto.background || {}),
      },
      frame: {
        ...defaults.frame,
        ...(rawPhoto.frame || {}),
      },
      layers,
    },
    canvas: {
      aspectRatio:
        source.canvas?.aspectRatio ??
        source.aspectRatio ??
        null,
      fit: source.canvas?.fit === "cover" ? "cover" : "contain",
      background: source.canvas?.background || "#000000",
    },
  };
}

export function nextZIndex(layers: StudioPhotoLayer[]) {
  return layers.reduce((highest, layer) => Math.max(highest, layer.zIndex), -1) + 1;
}

export function reorderLayers(
  layers: StudioPhotoLayer[],
  layerId: string,
  direction: "forward" | "backward" | "front" | "back"
) {
  const sorted = [...layers].sort((a, b) => a.zIndex - b.zIndex);
  const index = sorted.findIndex((layer) => layer.id === layerId);
  if (index < 0) return layers;

  const [target] = sorted.splice(index, 1);
  if (direction === "front") sorted.push(target);
  else if (direction === "back") sorted.unshift(target);
  else if (direction === "forward")
    sorted.splice(Math.min(sorted.length, index + 1), 0, target);
  else sorted.splice(Math.max(0, index - 1), 0, target);

  return sorted.map((layer, nextIndex) => ({ ...layer, zIndex: nextIndex }));
}

export function cloneLayer(layer: StudioPhotoLayer): StudioPhotoLayer {
  return {
    ...layer,
    id: `${layer.kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    x: Math.min(0.9, layer.x + 0.04),
    y: Math.min(0.9, layer.y + 0.04),
    zIndex: layer.zIndex + 1,
  } as StudioPhotoLayer;
}

export function autoEnhanceAdjustments(): StudioPhotoAdjustments {
  return {
    ...DEFAULT_PHOTO_ADJUSTMENTS,
    brightness: 6,
    contrast: 14,
    saturation: 12,
    exposure: 4,
    warmth: 2,
    highlights: -8,
    shadows: 12,
    sharpness: 18,
    vignette: 5,
  };
}

function isFilter(value: unknown): value is StudioPhotoFilterId {
  return PHOTO_FILTERS.some((filter) => filter.id === value);
}

function clampNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number
) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(min, Math.min(max, numeric));
}

type Matrix = number[];

const IDENTITY: Matrix = [
  1, 0, 0, 0, 0,
  0, 1, 0, 0, 0,
  0, 0, 1, 0, 0,
  0, 0, 0, 1, 0,
];

function multiply(a: Matrix, b: Matrix): Matrix {
  const output = new Array(20).fill(0);
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 5; col += 1) {
      if (col === 4) {
        output[row * 5 + col] =
          a[row * 5 + 4] +
          a[row * 5] * b[4] +
          a[row * 5 + 1] * b[9] +
          a[row * 5 + 2] * b[14] +
          a[row * 5 + 3] * b[19];
      } else {
        output[row * 5 + col] =
          a[row * 5] * b[col] +
          a[row * 5 + 1] * b[5 + col] +
          a[row * 5 + 2] * b[10 + col] +
          a[row * 5 + 3] * b[15 + col];
      }
    }
  }
  return output;
}

function saturationMatrix(amount: number): Matrix {
  const s = amount;
  const inv = 1 - s;
  const r = 0.2126 * inv;
  const g = 0.7152 * inv;
  const b = 0.0722 * inv;
  return [
    r + s, g, b, 0, 0,
    r, g + s, b, 0, 0,
    r, g, b + s, 0, 0,
    0, 0, 0, 1, 0,
  ];
}

function contrastMatrix(amount: number): Matrix {
  const t = 128 * (1 - amount);
  return [
    amount, 0, 0, 0, t,
    0, amount, 0, 0, t,
    0, 0, amount, 0, t,
    0, 0, 0, 1, 0,
  ];
}

function scaleMatrix(r: number, g: number, b: number): Matrix {
  return [
    r, 0, 0, 0, 0,
    0, g, 0, 0, 0,
    0, 0, b, 0, 0,
    0, 0, 0, 1, 0,
  ];
}

function offsetMatrix(r: number, g: number, b: number): Matrix {
  return [
    1, 0, 0, 0, r,
    0, 1, 0, 0, g,
    0, 0, 1, 0, b,
    0, 0, 0, 1, 0,
  ];
}

function filterMatrix(filter: StudioPhotoFilterId): Matrix {
  switch (filter) {
    case "vivid":
      return multiply(contrastMatrix(1.12), saturationMatrix(1.22));
    case "warm":
      return multiply(scaleMatrix(1.1, 1.02, 0.9), saturationMatrix(1.08));
    case "cool":
      return multiply(scaleMatrix(0.92, 1.02, 1.12), saturationMatrix(1.04));
    case "mono":
      return saturationMatrix(0);
    case "noir":
      return multiply(contrastMatrix(1.35), saturationMatrix(0));
    case "fade":
      return multiply(offsetMatrix(12, 12, 12), contrastMatrix(0.88));
    case "film":
      return multiply(
        offsetMatrix(4, 1, -3),
        multiply(scaleMatrix(1.06, 1.0, 0.94), contrastMatrix(1.08))
      );
    case "sepia":
      return [
        0.393, 0.769, 0.189, 0, 0,
        0.349, 0.686, 0.168, 0, 0,
        0.272, 0.534, 0.131, 0, 0,
        0, 0, 0, 1, 0,
      ];
    case "pastel":
      return multiply(
        offsetMatrix(14, 14, 18),
        multiply(contrastMatrix(0.9), saturationMatrix(0.82))
      );
    default:
      return IDENTITY;
  }
}

export function buildPhotoColorMatrix(
  filter: StudioPhotoFilterId,
  adjustments: StudioPhotoAdjustments
): number[] {
  let matrix = filterMatrix(filter);
  const exposure = Math.pow(2, adjustments.exposure / 100);
  const contrast = 1 + adjustments.contrast / 100;
  const saturation = 1 + adjustments.saturation / 100;
  const brightness = adjustments.brightness * 1.28;
  const warmth = adjustments.warmth / 100;
  const tint = adjustments.tint / 100;
  const fade = adjustments.fade / 100;
  const highlights = adjustments.highlights / 100;
  const shadows = adjustments.shadows / 100;

  matrix = multiply(scaleMatrix(exposure, exposure, exposure), matrix);
  matrix = multiply(contrastMatrix(contrast), matrix);
  matrix = multiply(saturationMatrix(saturation), matrix);
  matrix = multiply(
    scaleMatrix(1 + warmth * 0.18 + tint * 0.08, 1 - tint * 0.08, 1 - warmth * 0.18 + tint * 0.08),
    matrix
  );
  matrix = multiply(
    offsetMatrix(
      brightness + shadows * 20 + highlights * 4,
      brightness + shadows * 20 + highlights * 4,
      brightness + shadows * 20 + highlights * 4
    ),
    matrix
  );
  if (fade > 0) {
    matrix = multiply(offsetMatrix(fade * 22, fade * 22, fade * 22), multiply(contrastMatrix(1 - fade * 0.18), matrix));
  }

  return matrix.map((value) => (Number.isFinite(value) ? value : 0));
}
