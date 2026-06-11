// src/BerriesMap/BerriesPlaceSearch.ts

import Constants from "expo-constants";

export type BerriesPlaceResult = {
  id: string;
  title: string;
  subtitle: string;
  latitude: number;
  longitude: number;
  countryCode?: string;
};

function getGoogleMapsKey() {
  return (
    Constants.expoConfig?.ios?.config?.googleMapsApiKey ||
    Constants.expoConfig?.android?.config?.googleMaps?.apiKey ||
    ""
  );
}

function looksLikeCoordinates(query: string) {
  return /^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(query.trim());
}

export async function searchBerriesPlaces(
  query: string
): Promise<BerriesPlaceResult[]> {
  const clean = query.trim();
  if (!clean) return [];

  if (looksLikeCoordinates(clean)) {
    const [latText, lngText] = clean.split(",");
    const latitude = Number(latText.trim());
    const longitude = Number(lngText.trim());

    if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
      return [
        {
          id: `${latitude}-${longitude}-coords`,
          title: clean,
          subtitle: clean,
          latitude,
          longitude,
          countryCode: "",
        },
      ];
    }
  }

  const apiKey = getGoogleMapsKey();

  if (!apiKey) {
    console.log("GOOGLE PLACES ERROR: Missing Google Maps API key");
    return [];
  }

  try {
    const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask":
          "places.id,places.displayName,places.formattedAddress,places.location,places.addressComponents",
      },
      body: JSON.stringify({
        textQuery: clean,
        maxResultCount: 8,
      }),
    });

    const json = await response.json();

    if (!response.ok) {
      console.log("GOOGLE PLACES ERROR", json);
      return [];
    }

    const places = json?.places || [];

    return places
      .map((place: any, index: number) => {
        const latitude = Number(place?.location?.latitude);
        const longitude = Number(place?.location?.longitude);

        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
          return null;
        }

        const country =
          place?.addressComponents?.find((item: any) =>
            item?.types?.includes("country")
          )?.shortText || "";

        return {
          id: place.id || `${latitude}-${longitude}-${index}`,
          title: place?.displayName?.text || clean,
          subtitle: place?.formattedAddress || clean,
          latitude,
          longitude,
          countryCode: country,
        };
      })
      .filter(Boolean) as BerriesPlaceResult[];
  } catch (error) {
    console.log("SEARCH BERRIES PLACES ERROR", error);
    return [];
  }
}