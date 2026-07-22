import React from "react";
import { GenericProviderJobScreen } from "../../../../../src/components/berries-services/GenericServiceScreens";
import { GENERIC_SERVICE_CONFIGS } from "../../../../../src/components/berries-services/genericServiceConfigs";

export default function ElectricianProviderJobScreen() {
  return <GenericProviderJobScreen {...GENERIC_SERVICE_CONFIGS.electrician} />;
}
