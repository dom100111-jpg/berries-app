import React from "react";
import { GenericProviderJobsScreen } from "../../../../../src/components/berries-services/GenericServiceScreens";
import { GENERIC_SERVICE_CONFIGS } from "../../../../../src/components/berries-services/genericServiceConfigs";

export default function AmbulanceProviderJobsScreen() {
  return <GenericProviderJobsScreen {...GENERIC_SERVICE_CONFIGS.ambulance} />;
}
