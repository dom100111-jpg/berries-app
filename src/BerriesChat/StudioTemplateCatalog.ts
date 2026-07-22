
import type { StudioEditManifest, StudioProjectType } from "./StudioTypes";
import { supabase } from "../lib/supabase";

export type StudioTemplateCategory =
  | "For you"
  | "Story"
  | "Social"
  | "Product"
  | "Education"
  | "Vlog";

export type StudioTemplateDefinition = {
  id: string;
  title: string;
  category: StudioTemplateCategory;
  projectType: StudioProjectType;
  aspectRatio: number;
  accent: string;
  description: string;
  preview_url?: string | null;
  preview_thumbnail_url?: string | null;
  creator_label?: string | null;
  usage_count?: number | null;
  tags?: string[];
  is_featured?: boolean;
  manifest: Partial<StudioEditManifest>;
};

type StudioTemplateRow = {
  id: string;
  title: string;
  category: string;
  project_type: string;
  aspect_ratio: number | string | null;
  accent: string | null;
  description: string | null;
  preview_url: string | null;
  preview_thumbnail_url: string | null;
  creator_label: string | null;
  usage_count: number | null;
  tags: string[] | null;
  is_featured: boolean | null;
  manifest: Partial<StudioEditManifest> | null;
};

const TEMPLATE_CATEGORY_SET = new Set<StudioTemplateCategory>([
  "For you",
  "Story",
  "Social",
  "Product",
  "Education",
  "Vlog",
]);

function normalizeTemplateCategory(value: string): StudioTemplateCategory {
  return TEMPLATE_CATEGORY_SET.has(value as StudioTemplateCategory)
    ? (value as StudioTemplateCategory)
    : "For you";
}

function normalizeTemplateRow(row: StudioTemplateRow): StudioTemplateDefinition | null {
  if (!row?.id || !row.title) return null;
  const projectType: StudioProjectType =
    row.project_type === "video" ? "video" : "image";
  const aspectRatio = Number(row.aspect_ratio || 0);
  return {
    id: row.id,
    title: row.title,
    category: normalizeTemplateCategory(row.category),
    projectType,
    aspectRatio:
      Number.isFinite(aspectRatio) && aspectRatio > 0
        ? aspectRatio
        : projectType === "video"
          ? 9 / 16
          : 1,
    accent: row.accent || "#111827",
    description: row.description || "",
    preview_url: row.preview_url || null,
    preview_thumbnail_url: row.preview_thumbnail_url || null,
    creator_label: row.creator_label || null,
    usage_count: Number(row.usage_count || 0),
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    is_featured: Boolean(row.is_featured),
    manifest: row.manifest || {},
  };
}

export const STUDIO_TEMPLATES: StudioTemplateDefinition[] = [
  {
    id: "clean-story",
    title: "Clean story",
    category: "Story",
    projectType: "image",
    aspectRatio: 9 / 16,
    accent: "#111827",
    description: "Full-screen story with a movable bottom title.",
    manifest: {
      textOverlay: {
        text: "YOUR STORY",
        x: 0.5,
        y: 0.82,
        size: "large",
        color: "#ffffff",
        background: true,
        align: "center",
        fontStyle: "bold",
      },
    },
  },
  {
    id: "weekend-vlog",
    title: "Weekend vlog",
    category: "Vlog",
    projectType: "video",
    aspectRatio: 9 / 16,
    accent: "#0f172a",
    description: "Vertical vlog cover with a clean opening title.",
    manifest: {
      textOverlay: {
        text: "WEEKEND",
        x: 0.5,
        y: 0.22,
        size: "large",
        color: "#ffffff",
        background: false,
        align: "center",
        fontStyle: "bold",
      },
      video: { playbackRate: 1, muted: false, trimStartSeconds: 0, trimEndSeconds: null, coverTimeSeconds: 0 },
    },
  },
  {
    id: "product-focus",
    title: "Product focus",
    category: "Product",
    projectType: "image",
    aspectRatio: 4 / 5,
    accent: "#1f2937",
    description: "Portrait product layout with a strong headline.",
    manifest: {
      textOverlay: {
        text: "NEW COLLECTION",
        x: 0.5,
        y: 0.12,
        size: "medium",
        color: "#ffffff",
        background: true,
        align: "center",
        fontStyle: "bold",
      },
    },
  },
  {
    id: "quote-card",
    title: "Quote card",
    category: "Social",
    projectType: "image",
    aspectRatio: 1,
    accent: "#111827",
    description: "Square quote post with centered text.",
    manifest: {
      textOverlay: {
        text: "YOUR WORDS MATTER",
        x: 0.5,
        y: 0.5,
        size: "large",
        color: "#ffffff",
        background: true,
        align: "center",
        fontStyle: "serif",
      },
    },
  },
  {
    id: "lesson-highlight",
    title: "Lesson highlight",
    category: "Education",
    projectType: "image",
    aspectRatio: 4 / 5,
    accent: "#0f172a",
    description: "Teacher-friendly portrait announcement.",
    manifest: {
      textOverlay: {
        text: "TODAY WE LEARNED",
        x: 0.5,
        y: 0.16,
        size: "medium",
        color: "#ffffff",
        background: true,
        align: "center",
        fontStyle: "bold",
      },
    },
  },
  {
    id: "fast-recap",
    title: "Fast recap",
    category: "Vlog",
    projectType: "video",
    aspectRatio: 9 / 16,
    accent: "#111827",
    description: "A faster vertical recap for short videos.",
    manifest: {
      textOverlay: {
        text: "QUICK RECAP",
        x: 0.5,
        y: 0.14,
        size: "medium",
        color: "#ffffff",
        background: true,
        align: "center",
        fontStyle: "bold",
      },
      video: { playbackRate: 1.25, muted: false, trimStartSeconds: 0, trimEndSeconds: null, coverTimeSeconds: 0 },
    },
  },
  {
    id: "soft-moment",
    title: "Soft moment",
    category: "For you",
    projectType: "video",
    aspectRatio: 9 / 16,
    accent: "#334155",
    description: "Slower playback with a subtle caption.",
    manifest: {
      textOverlay: {
        text: "A MOMENT TO REMEMBER",
        x: 0.5,
        y: 0.84,
        size: "small",
        color: "#ffffff",
        background: true,
        align: "center",
        fontStyle: "regular",
      },
      video: { playbackRate: 0.75, muted: false, trimStartSeconds: 0, trimEndSeconds: null, coverTimeSeconds: 0 },
    },
  },
  {
    id: "announcement",
    title: "Announcement",
    category: "Social",
    projectType: "image",
    aspectRatio: 16 / 9,
    accent: "#111827",
    description: "Landscape announcement for wide screens.",
    manifest: {
      textOverlay: {
        text: "IMPORTANT UPDATE",
        x: 0.5,
        y: 0.5,
        size: "large",
        color: "#ffffff",
        background: true,
        align: "center",
        fontStyle: "bold",
      },
    },
  },
  {
    id: "before-class",
    title: "Class reminder",
    category: "Education",
    projectType: "video",
    aspectRatio: 9 / 16,
    accent: "#1e293b",
    description: "Vertical class reminder with a clear title.",
    manifest: {
      textOverlay: {
        text: "CLASS STARTS SOON",
        x: 0.5,
        y: 0.18,
        size: "medium",
        color: "#ffffff",
        background: true,
        align: "center",
        fontStyle: "bold",
      },
    },
  },
  {
    id: "sale-card",
    title: "Sale card",
    category: "Product",
    projectType: "image",
    aspectRatio: 1,
    accent: "#111827",
    description: "Square marketing post with a movable offer label.",
    manifest: {
      textOverlay: {
        text: "SHOP NOW",
        x: 0.5,
        y: 0.82,
        size: "large",
        color: "#ffffff",
        background: true,
        align: "center",
        fontStyle: "bold",
      },
    },
  },

  {
    id: "minimal-quote",
    title: "Minimal quote",
    category: "Social",
    projectType: "image",
    aspectRatio: 1,
    accent: "#18181b",
    description: "Square quote card with centered typography.",
    manifest: {
      canvas: { aspectRatio: 1, fit: "cover", background: "#000000" },
      textOverlay: {
        text: "SAY SOMETHING THAT MATTERS",
        x: 0.5, y: 0.5, size: "medium", color: "#ffffff",
        background: true, align: "center", fontStyle: "serif",
      },
    },
  },
  {
    id: "portrait-intro",
    title: "Portrait intro",
    category: "For you",
    projectType: "video",
    aspectRatio: 9 / 16,
    accent: "#27272a",
    description: "Vertical opening card for a personal video.",
    manifest: {
      canvas: { aspectRatio: 9 / 16, fit: "cover", background: "#000000" },
      textOverlay: {
        text: "MEET THE CREATOR",
        x: 0.5, y: 0.16, size: "medium", color: "#ffffff",
        background: true, align: "center", fontStyle: "bold",
      },
    },
  },
  {
    id: "three-step",
    title: "Three steps",
    category: "Education",
    projectType: "video",
    aspectRatio: 9 / 16,
    accent: "#111827",
    description: "Short tutorial template for a three-step explanation.",
    manifest: {
      canvas: { aspectRatio: 9 / 16, fit: "cover", background: "#000000" },
      textOverlay: {
        text: "STEP 1 • STEP 2 • STEP 3",
        x: 0.5, y: 0.84, size: "small", color: "#ffffff",
        background: true, align: "center", fontStyle: "bold",
      },
    },
  },
  {
    id: "wide-promo",
    title: "Wide promo",
    category: "Product",
    projectType: "image",
    aspectRatio: 16 / 9,
    accent: "#3f3f46",
    description: "Wide product announcement for landscape posts.",
    manifest: {
      canvas: { aspectRatio: 16 / 9, fit: "cover", background: "#000000" },
      textOverlay: {
        text: "AVAILABLE NOW",
        x: 0.76, y: 0.5, size: "large", color: "#ffffff",
        background: true, align: "center", fontStyle: "bold",
      },
    },
  },
  {
    id: "photo-frame",
    title: "Photo frame",
    category: "Story",
    projectType: "image",
    aspectRatio: 9 / 16,
    accent: "#27272a",
    description: "Story frame with a movable outline.",
    manifest: {
      canvas: { aspectRatio: 9 / 16, fit: "contain", background: "#000000" },
      elements: [
        { id: "frame", kind: "rectangle", x: 0.5, y: 0.5, width: 0.82, height: 0.76, color: "#ffffff", strokeWidth: 3 }
      ],
    },
  },
  {
    id: "before-after",
    title: "Before and after",
    category: "Product",
    projectType: "image",
    aspectRatio: 4 / 5,
    accent: "#111827",
    description: "Portrait comparison title.",
    manifest: {
      canvas: { aspectRatio: 4 / 5, fit: "cover", background: "#000000" },
      textOverlay: {
        text: "BEFORE / AFTER",
        x: 0.5, y: 0.1, size: "medium", color: "#ffffff",
        background: true, align: "center", fontStyle: "bold",
      },
    },
  },
  {
    id: "lesson-card",
    title: "Lesson card",
    category: "Education",
    projectType: "image",
    aspectRatio: 1,
    accent: "#1f2937",
    description: "Square classroom update.",
    manifest: {
      canvas: { aspectRatio: 1, fit: "contain", background: "#ffffff" },
      textOverlay: {
        text: "TODAY'S LESSON",
        x: 0.5, y: 0.88, size: "medium", color: "#111827",
        background: true, align: "center", fontStyle: "bold",
      },
    },
  },
  {
    id: "cinematic-title",
    title: "Cinematic title",
    category: "Vlog",
    projectType: "video",
    aspectRatio: 16 / 9,
    accent: "#09090b",
    description: "Landscape cinematic opening title.",
    manifest: {
      canvas: { aspectRatio: 16 / 9, fit: "cover", background: "#000000" },
      textOverlay: {
        text: "A BERRIES FILM",
        x: 0.5, y: 0.5, size: "large", color: "#ffffff",
        background: false, align: "center", fontStyle: "serif",
      },
    },
  },
  {
    id: "social-question",
    title: "Social question",
    category: "Social",
    projectType: "image",
    aspectRatio: 4 / 5,
    accent: "#27272a",
    description: "Portrait question card.",
    manifest: {
      canvas: { aspectRatio: 4 / 5, fit: "cover", background: "#000000" },
      textOverlay: {
        text: "WHAT DO YOU THINK?",
        x: 0.5, y: 0.78, size: "large", color: "#ffffff",
        background: true, align: "center", fontStyle: "bold",
      },
    },
  },
  {
    id: "fast-story",
    title: "Fast story",
    category: "Story",
    projectType: "video",
    aspectRatio: 9 / 16,
    accent: "#18181b",
    description: "Fast vertical story for short clips.",
    manifest: {
      canvas: { aspectRatio: 9 / 16, fit: "cover", background: "#000000" },
      textOverlay: {
        text: "WATCH THIS",
        x: 0.5, y: 0.13, size: "large", color: "#ffffff",
        background: true, align: "center", fontStyle: "bold",
      },
      video: { playbackRate: 1.35, muted: false, trimStartSeconds: 0, trimEndSeconds: null, coverTimeSeconds: 0 },
    },
  },
];

export function findStudioTemplate(templateId?: string | null) {
  return STUDIO_TEMPLATES.find((template) => template.id === templateId) || null;
}

export async function loadStudioTemplateCatalog(): Promise<StudioTemplateDefinition[]> {
  const { data, error } = await supabase
    .from("berries_studio_templates")
    .select(
      "id,title,category,project_type,aspect_ratio,accent,description,preview_url,preview_thumbnail_url,creator_label,usage_count,tags,is_featured,manifest"
    )
    .eq("is_active", true)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });

  if (error) {
    console.log("STUDIO TEMPLATES FALLBACK", error.message);
    return STUDIO_TEMPLATES;
  }

  const templates = ((data || []) as StudioTemplateRow[])
    .map(normalizeTemplateRow)
    .filter(Boolean) as StudioTemplateDefinition[];

  return templates.length ? templates : STUDIO_TEMPLATES;
}
