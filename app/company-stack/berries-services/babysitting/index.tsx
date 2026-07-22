import React from "react";
import ServiceHubScreen from "../../../../src/components/berries-services/ServiceHubScreen";
import { GENERIC_SERVICE_CONFIGS } from "../../../../src/components/berries-services/genericServiceConfigs";

export default function BabysittingHub() {
  return <ServiceHubScreen {...GENERIC_SERVICE_CONFIGS.babysitting} />;
}
