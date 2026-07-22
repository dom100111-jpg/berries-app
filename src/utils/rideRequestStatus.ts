export function mapTripStatusToRideRequestStatus(status?: string | null): string {
  const normalized = String(status || "").toLowerCase();

  if (normalized.includes("cancel")) return "cancelled";
  if (normalized.includes("complete")) return "completed";
  if (normalized.includes("picked")) return "picked_up";
  if (normalized.includes("arrived")) return "arrived";
  if (normalized.includes("driver_to_dropoff")) return "to_dropoff";
  if (normalized.includes("driver_to_pickup")) return "driver_to_pickup";
  if (normalized.includes("to_dropoff")) return "to_dropoff";
  if (normalized.includes("in_progress") || normalized.includes("on_trip")) return "in_progress";
  if (normalized.includes("accept") || normalized.includes("assign")) return "assigned";

  return "assigned";
}
