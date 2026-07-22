import React from "react";
import ServiceHubScreen from "../../../../src/components/berries-services/ServiceHubScreen";

export default function EducationHub() {
  return (
    <ServiceHubScreen
      serviceType="education"
      title="Berries Education"
      providerTitle="Education"
      description="Tutoring, learning support, and education services."
      icon="school-outline"
      color="#14b8a6"
      dashboardPath="/company-stack/berries-services/education/provider/dashboard"
      registerPath="/company-stack/berries-services/education/provider/register"
    />
  );
}
