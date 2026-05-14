import { supabase } from "./supabase";

export const MARKETPLACE_PRODUCT_IMAGE_BUCKET = "marketplace-products";
export const MARKETPLACE_PRODUCT_VIDEO_BUCKET = "marketplace-product-videos";

export type MarketplaceProductRowLite = {
  id: string;
  image_path?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

export type MarketplaceProductImageRowLite = {
  id: string;
  product_id: string;
  image_path?: string | null;
  is_cover?: boolean | null;
  position?: number | null;
  created_at?: string | null;
};

function sanitizePath(path?: string | null) {
  if (!path) return "";
  return String(path).trim().replace(/^\/+/, "");
}

export function isRemoteUrl(value?: string | null) {
  const safe = String(value || "").trim().toLowerCase();
  return safe.startsWith("http://") || safe.startsWith("https://");
}

export function appendVersion(url: string, version?: string | null) {
  if (!url) return "";
  const safeVersion = encodeURIComponent(version || url);
  return `${url}${url.includes("?") ? "&" : "?"}v=${safeVersion}`;
}

export async function resolveMarketplaceImageUrl(
  path?: string | null,
  updatedAt?: string | null
) {
  const cleanPath = sanitizePath(path);
  if (!cleanPath) return "";

  if (isRemoteUrl(cleanPath)) {
    return appendVersion(cleanPath, updatedAt || cleanPath);
  }

  try {
    const { data, error } = await supabase.storage
      .from(MARKETPLACE_PRODUCT_IMAGE_BUCKET)
      .createSignedUrl(cleanPath, 60 * 60);

    if (!error && data?.signedUrl) {
      return appendVersion(data.signedUrl, updatedAt || cleanPath);
    }
  } catch {
    // fall through to public url
  }

  const { data } = supabase.storage
    .from(MARKETPLACE_PRODUCT_IMAGE_BUCKET)
    .getPublicUrl(cleanPath);

  return appendVersion(data?.publicUrl || "", updatedAt || cleanPath);
}

export async function buildMarketplaceProductImageMap(
  products: MarketplaceProductRowLite[],
  imageRows: MarketplaceProductImageRowLite[]
) {
  const firstImageByProductId: Record<string, MarketplaceProductImageRowLite> = {};

  for (const row of imageRows) {
    if (!row.product_id || !row.image_path) continue;
    if (!firstImageByProductId[row.product_id]) {
      firstImageByProductId[row.product_id] = row;
    }
  }

  const resolved: Record<string, string> = {};

  for (const product of products) {
    const imageRow = firstImageByProductId[product.id];
    const finalPath = imageRow?.image_path || product.image_path || "";
    const version =
      product.updated_at ||
      imageRow?.created_at ||
      product.created_at ||
      finalPath;

    resolved[product.id] = await resolveMarketplaceImageUrl(finalPath, version);
  }

  return resolved;
}