import React from "react";
import { GenericProviderJobsScreen } from "../../../../../src/components/berries-services/GenericServiceScreens";
import { GENERIC_SERVICE_CONFIGS } from "../../../../../src/components/berries-services/genericServiceConfigs";

export default function MechanicProviderJobsScreen() {
  return <GenericProviderJobsScreen {...GENERIC_SERVICE_CONFIGS.mechanic} />;
}
