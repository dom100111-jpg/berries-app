import React from "react";
import { GenericServiceTrackingScreen } from "../../../../src/components/berries-services/GenericServiceScreens";
import { GENERIC_SERVICE_CONFIGS } from "../../../../src/components/berries-services/genericServiceConfigs";

export default function MotorcycleTrackingScreen() {
  return <GenericServiceTrackingScreen {...GENERIC_SERVICE_CONFIGS.motorcycle} />;
}
