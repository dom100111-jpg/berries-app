import React from "react";
import ServiceHubScreen from "../../../../src/components/berries-services/ServiceHubScreen";

export default function BusHub() {
  return (
    <ServiceHubScreen
      serviceType="bus"
      title="Berries Bus"
      providerTitle="Bus"
      description="Group transport, city movement, and bus service bookings."
      icon="bus"
      color="#0f67ff"
      dashboardPath="/company-stack/berries-services/bus/provider/dashboard"
      registerPath="/company-stack/berries-services/bus/provider/register"
    />
  );
}
