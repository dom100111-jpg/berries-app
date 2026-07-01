// src/deepLinks/DeepLinkHandler.ts
// ENTERPRISE EDITION - Deep Link Handler with Trip Sharing

import * as Linking from "expo-linking";
import { router } from "expo-router";

// --- TYPES ---
export type DeepLinkType = 
  | "trip" 
  | "driver_invite" 
  | "promo" 
  | "rider_invite";

export type DeepLinkData = {
  type: DeepLinkType;
  id?: string;
  code?: string;
  ref?: string;
};

// --- DEEP LINK HANDLER ---
export class DeepLinkHandler {
  private static instance: DeepLinkHandler | null = null;
  private pendingLink: DeepLinkData | null = null;

  private constructor() {
    // Listen for deep links
    Linking.addEventListener("url", ({ url }) => {
      this.handleUrl(url);
    });

    // Check for initial link
    Linking.getInitialURL().then((url) => {
      if (url) {
        this.handleUrl(url);
      }
    });
  }

  static getInstance(): DeepLinkHandler {
    if (!DeepLinkHandler.instance) {
      DeepLinkHandler.instance = new DeepLinkHandler();
    }
    return DeepLinkHandler.instance;
  }

  private handleUrl(url: string) {
    const data = this.parseUrl(url);
    if (!data) return;

    this.pendingLink = data;
    this.navigate(data);
  }

  private parseUrl(url: string): DeepLinkData | null {
    try {
      const parsed = Linking.parse(url);
      const path = parsed.path || "";
      const queryParams = parsed.queryParams || {};

      // Example: berries://trip/123?ref=abc
      // or: berries://driver_invite?code=XYZ
      // or: berries://promo?code=SAVE20

      if (path.startsWith("trip/")) {
        return {
          type: "trip",
          id: path.replace("trip/", ""),
          ref: queryParams.ref as string,
        };
      }

      if (path === "driver_invite") {
        return {
          type: "driver_invite",
          code: queryParams.code as string,
        };
      }

      if (path === "promo") {
        return {
          type: "promo",
          code: queryParams.code as string,
        };
      }

      if (path === "rider_invite") {
        return {
          type: "rider_invite",
          code: queryParams.code as string,
        };
      }

      return null;
    } catch (error) {
      console.error("[DeepLinkHandler] Failed to parse URL:", error);
      return null;
    }
  }

  private navigate(data: DeepLinkData) {
    switch (data.type) {
      case "trip":
        router.push({
          pathname: "/company-stack/berries-services/ride/rider/trip" as any,
          params: { tripId: data.id, ref: data.ref },
        });
        break;
      case "driver_invite":
        router.push({
          pathname: "/company-stack/berries-services/ride/provider/register" as any,
          params: { code: data.code },
        });
        break;
      case "promo":
        router.push({
          pathname: "/company-stack/berries-services/ride/rider/dashboard" as any,
          params: { promo: data.code },
        });
        break;
      case "rider_invite":
        router.push({
          pathname: "/company-stack/berries-services/ride/rider/register" as any,
          params: { code: data.code },
        });
        break;
    }
  }

  getPendingLink(): DeepLinkData | null {
    return this.pendingLink;
  }

  clearPendingLink() {
    this.pendingLink = null;
  }

  // --- TRIP SHARING ---
  static generateTripLink(tripId: string, ref?: string): string {
    const baseUrl = "berries://";
    const refParam = ref ? `?ref=${ref}` : "";
    return `${baseUrl}trip/${tripId}${refParam}`;
  }

  static generateDriverInviteLink(code: string): string {
    return `berries://driver_invite?code=${code}`;
  }

  static generatePromoLink(code: string): string {
    return `berries://promo?code=${code}`;
  }

  static async shareTrip(tripId: string, ref?: string) {
    const link = this.generateTripLink(tripId, ref);
    // Use Expo Sharing API to share the link
    // import * as Sharing from "expo-sharing";
    // await Sharing.shareAsync(link);
    console.log("[DeepLinkHandler] Share trip:", link);
  }
}

// --- SINGLETON EXPORT ---
export const deepLinkHandler = DeepLinkHandler.getInstance();