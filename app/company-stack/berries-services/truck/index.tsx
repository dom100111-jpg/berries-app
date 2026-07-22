import React from "react";
import ServiceHubScreen from "../../../../src/components/berries-services/ServiceHubScreen";

export default function TruckHub() {
  return (
    <ServiceHubScreen
      serviceType="truck"
      title="Berries Truck"
      providerTitle="Truck"
      description="Heavy transport, truck bookings, and moving support."
      icon="truck-outline"
      color="#64748b"
      dashboardPath="/company-stack/berries-services/truck/provider/dashboard"
      registerPath="/company-stack/berries-services/truck/provider/register"
    />
  );
}
