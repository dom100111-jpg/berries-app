// src/store/usePlumbingStore.ts
// BERRIES PLUMBING - Zustand State Store
// Manages plumbing job state with AsyncStorage persistence.

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  isValidTransition,
  normalizeJobPhase,
  isActive,
  type JobPhase,
} from "../services/PlumbingStateEngine";

// --- TYPES ---

export type PlumberProfile = {
  id: string;
  userId: string;
  fullName: string | null;
  displayName: string | null;
  phone: string | null;
  profilePhotoUrl: string | null;
  serviceRadiusKm: number;
  isAvailable: boolean;
  isVerified: boolean;
  ratingAvg: number;
  ratingCount: number;
};

export type PlumbingRequest = {
  id: string;
  customerId: string;
  providerId: string | null;
  status: JobPhase;
  address: string;
  latitude: number | null;
  longitude: number | null;
  problemType: string;
  description: string;
  urgency: string;
  preferredDate: string | null;
  preferredTime: string | null;
  acceptedAt: string | null;
  startedAt: string | null;
  providerCompletedAt: string | null;
  customerConfirmedAt: string | null;
  ratedAt: string | null;
  cancelledAt: string | null;
  expiredAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PlumbingMessage = {
  id: string;
  requestId: string;
  senderId: string;
  message: string | null;
  imageUrl: string | null;
  isSystem: boolean;
  createdAt: string;
};

export type PlumbingOffer = {
  id: string;
  requestId: string;
  providerId: string;
  status: "sent" | "opened" | "accepted" | "expired" | "declined";
  sentAt: string;
  openedAt: string | null;
  acceptedAt: string | null;
  expiredAt: string | null;
};

export type PlumbingState = {
  // --- Provider State ---
  profile: PlumberProfile | null;
  isOnline: boolean;
  liveLocation: { latitude: number; longitude: number; heading: number } | null;

  // --- Active Job State ---
  activeRequest: PlumbingRequest | null;
  incomingOffers: PlumbingOffer[];
  messages: PlumbingMessage[];

  // --- Actions ---
  setProfile: (profile: PlumberProfile | null) => void;
  setOnline: (online: boolean) => void;
  setLiveLocation: (location: { latitude: number; longitude: number; heading: number } | null) => void;
  setActiveRequest: (request: PlumbingRequest | null) => void;
  updateRequestStatus: (status: JobPhase, note?: string) => void;
  addIncomingOffer: (offer: PlumbingOffer) => void;
  removeIncomingOffer: (offerId: string) => void;
  clearIncomingOffers: () => void;
  addMessage: (message: PlumbingMessage) => void;
  setMessages: (messages: PlumbingMessage[]) => void;
  clearActiveJob: () => void;
  reset: () => void;
};

export const usePlumbingStore = create<PlumbingState>()(
  persist(
    (set, get) => ({
      // --- Initial State ---
      profile: null,
      isOnline: false,
      liveLocation: null,
      activeRequest: null,
      incomingOffers: [],
      messages: [],

      // --- Actions ---

      setProfile: (profile) => set({ profile }),

      setOnline: (isOnline) => set({ isOnline }),

      setLiveLocation: (liveLocation) => set({ liveLocation }),

      setActiveRequest: (request) => {
        if (request) {
          // Normalize status on load
          const normalized = normalizeJobPhase(request.status);
          set({
            activeRequest: { ...request, status: normalized },
          });
        } else {
          set({ activeRequest: null });
        }
      },

      updateRequestStatus: (rawStatus, note) => {
        const current = get();
        const request = current.activeRequest;
        if (!request) return;

        const status = normalizeJobPhase(rawStatus);
        const from = normalizeJobPhase(request.status);

        if (!isValidTransition(from, status)) {
          console.warn(
            `[PlumbingStore] Invalid transition: ${from} -> ${status}`
          );
          return;
        }

        const updates: Partial<PlumbingRequest> = {
          status,
          updatedAt: new Date().toISOString(),
        };

        if (status === "accepted") updates.acceptedAt = new Date().toISOString();
        if (status === "in_progress") updates.startedAt = new Date().toISOString();
        if (status === "provider_completed")
          updates.providerCompletedAt = new Date().toISOString();
        if (status === "customer_confirmed")
          updates.customerConfirmedAt = new Date().toISOString();
        if (status === "rated") updates.ratedAt = new Date().toISOString();
        if (status === "cancelled") updates.cancelledAt = new Date().toISOString();
        if (status === "expired") updates.expiredAt = new Date().toISOString();

        set({
          activeRequest: { ...request, ...updates },
        });
      },

      addIncomingOffer: (offer) => {
        set((state) => {
          if (state.incomingOffers.some((o) => o.id === offer.id)) return state;
          return { incomingOffers: [...state.incomingOffers, offer] };
        });
      },

      removeIncomingOffer: (offerId) => {
        set((state) => ({
          incomingOffers: state.incomingOffers.filter((o) => o.id !== offerId),
        }));
      },

      clearIncomingOffers: () => set({ incomingOffers: [] }),

      addMessage: (message) => {
        set((state) => {
          if (state.messages.some((m) => m.id === message.id)) return state;
          return { messages: [...state.messages, message] };
        });
      },

      setMessages: (messages) => set({ messages }),

      clearActiveJob: () =>
        set({
          activeRequest: null,
          messages: [],
          incomingOffers: [],
        }),

      reset: () =>
        set({
          profile: null,
          isOnline: false,
          liveLocation: null,
          activeRequest: null,
          incomingOffers: [],
          messages: [],
        }),
    }),
    {
      name: "berries-plumbing-store",
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        profile: state.profile,
        isOnline: state.isOnline,
        activeRequest: state.activeRequest,
      }),
    }
  )
);
