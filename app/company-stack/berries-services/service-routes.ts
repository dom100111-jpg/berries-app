// Shared service-aware route resolver used by the Berries notification system.

export function normalizeServiceKey(value?: string | null) {
  const normalized = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/_/g, "-")
    .replace(/\s+/g, "-");

  if (normalized === "teacher" || normalized === "private-teaching") {
    return "private-teacher";
  }
  return normalized;
}

export function serviceHomePath(serviceType?: string | null) {
  const service = normalizeServiceKey(serviceType);
  if (!service || service === "all" || service === "platform") {
    return "/company-stack/berries-services";
  }
  return `/company-stack/berries-services/${service}`;
}

export function serviceAdminPath(serviceType?: string | null) {
  const service = normalizeServiceKey(serviceType);
  if (!service || service === "all" || service === "platform") return "";
  return `/company-stack/berries-services/${service}/admin`;
}

export function providerDashboardPath(serviceType?: string | null) {
  const service = normalizeServiceKey(serviceType);
  if (!service || service === "all" || service === "platform") return "";

  // Private Teacher has its own teacher workspace rather than /provider/dashboard.
  if (service === "private-teacher") {
    return "/company-stack/berries-services/private-teacher/teacher";
  }

  return `/company-stack/berries-services/${service}/provider/dashboard`;
}

export function providerJobPath(serviceType?: string | null) {
  const service = normalizeServiceKey(serviceType);
  if (!service || service === "all" || service === "platform") return "";

  if (service === "private-teacher") {
    return "/company-stack/berries-services/private-teacher/teacher/lesson";
  }

  return `/company-stack/berries-services/${service}/provider/job`;
}

export function providerVerificationPath(serviceType?: string | null) {
  const service = normalizeServiceKey(serviceType);
  if (!service || service === "all" || service === "platform") return "";
  return `/company-stack/berries-services/${service}/admin/provider-verification`;
}
