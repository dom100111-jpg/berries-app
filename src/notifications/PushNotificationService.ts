// src/notifications/PushNotificationService.ts
// PURE REACT NATIVE - NO EXTERNAL DEPENDENCIES
// Uses AppState + Alert for notifications.

import { AppState, AppStateStatus, Alert, Vibration, Linking } from "react-native";
import { router } from "expo-router";

// --- TYPES ---
export type NotificationType = 
  | "ride_request"
  | "ride_accepted"
  | "driver_arrived"
  | "ride_started"
  | "ride_completed"
  | "promo";

export type NotificationData = {
  type: NotificationType;
  title: string;
  body: string;
  data?: Record<string, any>;
};

// --- PURE JS NOTIFICATION SERVICE ---
export class PushNotificationService {
  private static instance: PushNotificationService | null = null;
  private appState: AppStateStatus = "active";
  private pendingNotifications: NotificationData[] = [];

  private constructor() {
    // Listen to app state changes
    AppState.addEventListener("change", (nextAppState) => {
      this.appState = nextAppState;
      console.log(`[Notifications] App state: ${nextAppState}`);

      // If app becomes active, show any pending notifications
      if (nextAppState === "active" && this.pendingNotifications.length > 0) {
        this.flushPendingNotifications();
      }
    });

    // Listen for deep links (for notification taps)
    Linking.addEventListener("url", ({ url }) => {
      this.handleDeepLink(url);
    });
  }

  static getInstance(): PushNotificationService {
    if (!PushNotificationService.instance) {
      PushNotificationService.instance = new PushNotificationService();
    }
    return PushNotificationService.instance;
  }

  // --- PUBLIC API ---

  async register(): Promise<string> {
    // No registration needed for pure React Native
    console.log("[Notifications] Using pure React Native notifications");
    return "pure-react-native";
  }

  sendLocalNotification(notification: NotificationData) {
    console.log("[Notifications] Sending:", notification.title);

    // If app is in background, queue it
    if (this.appState === "background") {
      this.pendingNotifications.push(notification);
      // Vibrate to notify the user
      Vibration.vibrate([300, 100, 300, 100, 300]);
      return;
    }

    // If app is active, show alert immediately
    this.showAlert(notification);
  }

  sendRideRequestNotification(driverId: string, rideData: any) {
    this.sendLocalNotification({
      type: "ride_request",
      title: "🚗 New Ride Request",
      body: `You have a new ride request from ${rideData.riderName || "a rider"}`,
      data: { driverId, rideData },
    });
  }

  sendRideAcceptedNotification(riderId: string, driverInfo: any) {
    this.sendLocalNotification({
      type: "ride_accepted",
      title: "✅ Ride Accepted",
      body: `${driverInfo.name || "Your driver"} is on the way!`,
      data: { riderId, driverInfo },
    });
  }

  sendDriverArrivedNotification(riderId: string) {
    this.sendLocalNotification({
      type: "driver_arrived",
      title: "📍 Driver Arrived",
      body: "Your driver has arrived at the pickup location!",
      data: { riderId },
    });
  }

  sendRideStartedNotification(riderId: string) {
    this.sendLocalNotification({
      type: "ride_started",
      title: "🚀 Ride Started",
      body: "Your ride is now in progress!",
      data: { riderId },
    });
  }

  sendRideCompletedNotification(riderId: string, fare: number) {
    this.sendLocalNotification({
      type: "ride_completed",
      title: "✅ Ride Completed",
      body: `Your ride is complete! Total fare: ${fare}`,
      data: { riderId, fare },
    });
  }

  sendPromoNotification(code: string, discount: string) {
    this.sendLocalNotification({
      type: "promo",
      title: "🎉 Special Offer!",
      body: `Use code ${code} for ${discount} off your next ride!`,
      data: { code, discount },
    });
  }

  getToken(): string | null {
    return "pure-react-native";
  }

  async reset() {
    this.pendingNotifications = [];
    console.log("[Notifications] Reset");
  }

  // --- PRIVATE METHODS ---

  private showAlert(notification: NotificationData) {
    Alert.alert(
      notification.title,
      notification.body,
      [
        {
          text: "View",
          onPress: () => this.handleNotificationTap(notification.data),
        },
        {
          text: "Close",
          style: "cancel",
        },
      ],
      { cancelable: true }
    );
  }

  private flushPendingNotifications() {
    while (this.pendingNotifications.length > 0) {
      const notification = this.pendingNotifications.shift();
      if (notification) {
        this.showAlert(notification);
      }
    }
  }

  private handleNotificationTap(data?: Record<string, any>) {
    if (!data) return;

    console.log("[Notifications] Tapped:", data);

    // Navigate based on notification type
    if (data.type === "ride_request") {
      router.push("/company-stack/berries-services/ride/provider/dashboard");
    } else if (data.type === "ride_accepted") {
      router.push("/company-stack/berries-services/ride/rider/dashboard");
    } else if (data.type === "driver_arrived") {
      router.push("/company-stack/berries-services/ride/rider/dashboard");
    } else if (data.type === "promo") {
      router.push("/company-stack/berries-services/ride/rider/dashboard");
    }
  }

  private handleDeepLink(url: string) {
    console.log("[Notifications] Deep link received:", url);
    // Handle deep links if needed
  }
}

// --- SINGLETON EXPORT ---
export const pushNotifications = PushNotificationService.getInstance();