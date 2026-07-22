import React from "react";
import ServiceHubScreen from "../../../../src/components/berries-services/ServiceHubScreen";

export default function LogisticsHub() {
  return (
    <ServiceHubScreen
      serviceType="logistics"
      title="Berries Logistics"
      providerTitle="Logistics"
      description="Commercial logistics, fleet jobs, and transport support."
      icon="warehouse"
      color="#8b5cf6"
      dashboardPath="/company-stack/berries-services/logistics/provider/dashboard"
      registerPath="/company-stack/berries-services/logistics/provider/register"
    />
  );
}
