import React from "react";
import ServiceHubScreen from "../../../../src/components/berries-services/ServiceHubScreen";

export default function AmbulanceHub() {
  return (
    <ServiceHubScreen
      serviceType="ambulance"
      title="Berries Ambulance"
      providerTitle="Ambulance"
      description="Emergency medical transport and urgent care response."
      icon="ambulance"
      color="#ef4444"
      dashboardPath="/company-stack/berries-services/ambulance/provider/dashboard"
      registerPath="/company-stack/berries-services/ambulance/provider/register"
    />
  );
}
