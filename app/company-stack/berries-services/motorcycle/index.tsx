import React from "react";
import ServiceHubScreen from "../../../../src/components/berries-services/ServiceHubScreen";

export default function MotorcycleHub() {
  return (
    <ServiceHubScreen
      serviceType="motorcycle"
      title="Berries Motorcycle"
      providerTitle="Motorcycle"
      description="Fast motorcycle jobs and local service support."
      icon="motorbike"
      color="#f59e0b"
      dashboardPath="/company-stack/berries-services/motorcycle/provider/dashboard"
      registerPath="/company-stack/berries-services/motorcycle/provider/register"
    />
  );
}
