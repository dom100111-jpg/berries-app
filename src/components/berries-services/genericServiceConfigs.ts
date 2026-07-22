import { MaterialCommunityIcons } from "@expo/vector-icons";
import type { BerriesService } from "../../hooks/use-live-location";

export type GenericServiceScreenConfig = {
  serviceType: BerriesService;
  title: string;
  providerTitle: string;
  description: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  color: string;
  dashboardPath: string;
  registerPath: string;
};

export const GENERIC_SERVICE_CONFIGS: Record<string, GenericServiceScreenConfig> = {
  ambulance: {
    serviceType: "ambulance",
    title: "Berries Ambulance",
    providerTitle: "Ambulance",
    description: "Emergency medical transport and urgent care response.",
    icon: "ambulance",
    color: "#ef4444",
    dashboardPath: "/company-stack/berries-services/ambulance/provider/dashboard",
    registerPath: "/company-stack/berries-services/ambulance/provider/register",
  },
  babysitting: {
    serviceType: "babysitting",
    title: "Berries Babysitter",
    providerTitle: "Babysitter",
    description: "Trusted childcare and babysitting support.",
    icon: "baby-face",
    color: "#f59e0b",
    dashboardPath: "/company-stack/berries-services/babysitting/provider/dashboard",
    registerPath: "/company-stack/berries-services/babysitting/provider/register",
  },
  cleaning: {
    serviceType: "cleaning",
    title: "Berries Cleaner",
    providerTitle: "Cleaner",
    description: "Cleaning services for homes and offices.",
    icon: "broom",
    color: "#f59e0b",
    dashboardPath: "/company-stack/berries-services/cleaning/provider/dashboard",
    registerPath: "/company-stack/berries-services/cleaning/provider/register",
  },
  education: {
    serviceType: "education",
    title: "Berries Education",
    providerTitle: "Education",
    description: "Tutoring, learning support, and education services.",
    icon: "school-outline",
    color: "#14b8a6",
    dashboardPath: "/company-stack/berries-services/education/provider/dashboard",
    registerPath: "/company-stack/berries-services/education/provider/register",
  },
  electrician: {
    serviceType: "electrician",
    title: "Berries Electrician",
    providerTitle: "Electrician",
    description: "Electrical repairs, installations, and urgent support.",
    icon: "lightning-bolt",
    color: "#7c3aed",
    dashboardPath: "/company-stack/berries-services/electrician/provider/dashboard",
    registerPath: "/company-stack/berries-services/electrician/provider/register",
  },
  gardening: {
    serviceType: "gardening",
    title: "Berries Gardener",
    providerTitle: "Gardener",
    description: "Gardening, landscaping, and outdoor maintenance.",
    icon: "flower",
    color: "#22c55e",
    dashboardPath: "/company-stack/berries-services/gardening/provider/dashboard",
    registerPath: "/company-stack/berries-services/gardening/provider/register",
  },
  logistics: {
    serviceType: "logistics",
    title: "Berries Logistics",
    providerTitle: "Logistics",
    description: "Commercial logistics, fleet jobs, and transport support.",
    icon: "warehouse",
    color: "#8b5cf6",
    dashboardPath: "/company-stack/berries-services/logistics/provider/dashboard",
    registerPath: "/company-stack/berries-services/logistics/provider/register",
  },
  mechanic: {
    serviceType: "mechanic",
    title: "Berries Mechanic",
    providerTitle: "Mechanic",
    description: "Vehicle repairs, inspection, and local mechanic support.",
    icon: "wrench",
    color: "#8b5cf6",
    dashboardPath: "/company-stack/berries-services/mechanic/provider/dashboard",
    registerPath: "/company-stack/berries-services/mechanic/provider/register",
  },
  motorcycle: {
    serviceType: "motorcycle",
    title: "Berries Motorcycle",
    providerTitle: "Motorcycle",
    description: "Fast motorcycle jobs and local service support.",
    icon: "motorbike",
    color: "#f59e0b",
    dashboardPath: "/company-stack/berries-services/motorcycle/provider/dashboard",
    registerPath: "/company-stack/berries-services/motorcycle/provider/register",
  },
  nursing: {
    serviceType: "nursing",
    title: "Berries Nurse",
    providerTitle: "Nurse",
    description: "Home nursing, patient support, and care visits.",
    icon: "stethoscope",
    color: "#0f67ff",
    dashboardPath: "/company-stack/berries-services/nursing/provider/dashboard",
    registerPath: "/company-stack/berries-services/nursing/provider/register",
  },
  towing: {
    serviceType: "towing",
    title: "Berries Towing",
    providerTitle: "Towing",
    description: "Roadside towing and vehicle recovery support.",
    icon: "tow-truck",
    color: "#f59e0b",
    dashboardPath: "/company-stack/berries-services/towing/provider/dashboard",
    registerPath: "/company-stack/berries-services/towing/provider/register",
  },
  truck: {
    serviceType: "truck",
    title: "Berries Truck",
    providerTitle: "Truck",
    description: "Heavy transport, truck bookings, and moving support.",
    icon: "truck-outline",
    color: "#64748b",
    dashboardPath: "/company-stack/berries-services/truck/provider/dashboard",
    registerPath: "/company-stack/berries-services/truck/provider/register",
  },
};
