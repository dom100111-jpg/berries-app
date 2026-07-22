import React from "react";
import ServiceHubScreen from "../../../../src/components/berries-services/ServiceHubScreen";

export default function TowingHub() {
  return (
    <ServiceHubScreen
      serviceType="towing"
      title="Berries Towing"
      providerTitle="Towing"
      description="Roadside towing and vehicle recovery support."
      icon="tow-truck"
      color="#f59e0b"
      dashboardPath="/company-stack/berries-services/towing/provider/dashboard"
      registerPath="/company-stack/berries-services/towing/provider/register"
    />
  );
}
