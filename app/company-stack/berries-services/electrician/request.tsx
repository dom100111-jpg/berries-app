import React from "react";
import { GenericServiceRequestScreen } from "../../../../src/components/berries-services/GenericServiceScreens";
import { GENERIC_SERVICE_CONFIGS } from "../../../../src/components/berries-services/genericServiceConfigs";

export default function ElectricianRequestScreen() {
  return <GenericServiceRequestScreen {...GENERIC_SERVICE_CONFIGS.electrician} />;
}
