import { Redirect, useLocalSearchParams } from "expo-router";
import React from "react";

export default function RideTripRedirect() {
  const { requestId } = useLocalSearchParams<{ requestId?: string }>();
  const activeRequestId = Array.isArray(requestId) ? requestId[0] : requestId;

  return (
    <Redirect
      href={{
        pathname: "/company-stack/berries-services/ride/request",
        params: activeRequestId
          ? { activeRequestId, openLiveTrip: "true" }
          : {},
      }}
    />
  );
}
