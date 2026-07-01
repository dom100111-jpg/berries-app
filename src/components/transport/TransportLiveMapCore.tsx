// src/components/transport/TransportLiveMapCore.tsx

import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, { forwardRef, useImperativeHandle, useMemo, useRef } from "react";
import { Platform, StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import MapView, {
  Marker,
  Polyline,
  PROVIDER_GOOGLE,
  Region,
} from "react-native-maps";

import { BERRIES_CLIENT_MAP_STYLE } from "../../BerriesMap/BerriesMapStyles";

export type TransportMapPoint = {
  latitude: number;
  longitude: number;
};

export type TransportMapCar = {
  id: string;
  point: TransportMapPoint;
  heading?: number | null;
  title?: string;
  description?: string;
  etaText?: string;
  active?: boolean;
  onPress?: () => void;
};

export type TransportMapStyleMode = "original" | "dark" | "silver";

export type TransportLiveMapHandle = {
  recenter: () => void;
  focusPoint: (point: TransportMapPoint, zoom?: number) => void;
  focusRoute: (start: TransportMapPoint, end: TransportMapPoint) => void;
  followCar: (car: TransportMapPoint, target?: TransportMapPoint | null) => void;
  animateCamera: (
    camera: {
      center: TransportMapPoint;
      zoom?: number;
      pitch?: number;
      heading?: number;
    },
    options?: { duration?: number }
  ) => void;
};

export type TransportLiveMapRef = TransportLiveMapHandle;

type Props = {
  styleMode?: TransportMapStyleMode;
  initialPoint?: TransportMapPoint | null;
  pickupPoint?: TransportMapPoint | null;
  dropoffPoint?: TransportMapPoint | null;
  nearbyDrivers?: TransportMapCar[];
  cars?: TransportMapCar[];
  driverToPickupRoute?: TransportMapPoint[];
  pickupToDropoffRoute?: TransportMapPoint[];
  activeRoute?: TransportMapPoint[];
  showUserLocation?: boolean;
  showCompass?: boolean;
  onMapReady?: () => void;
  onMapPress?: (point: TransportMapPoint) => void;
  onPanDrag?: () => void;
  onUserMoveMap?: () => void;
  containerStyle?: StyleProp<ViewStyle>;
};

const DEFAULT_POINT: TransportMapPoint = {
  latitude: 24.1477,
  longitude: 120.6736,
};

function regionFromPoint(point: TransportMapPoint): Region {
  return {
    latitude: point.latitude,
    longitude: point.longitude,
    latitudeDelta: 0.035,
    longitudeDelta: 0.035,
  };
}

function bearing(from: TransportMapPoint, to: TransportMapPoint) {
  const lat1 = (from.latitude * Math.PI) / 180;
  const lat2 = (to.latitude * Math.PI) / 180;
  const dLng = ((to.longitude - from.longitude) * Math.PI) / 180;

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);

  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

const TransportLiveMap = forwardRef<TransportLiveMapHandle, Props>(
  (
    {
      styleMode = "silver",
      initialPoint,
      pickupPoint,
      dropoffPoint,
      nearbyDrivers,
      cars,
      driverToPickupRoute = [],
      pickupToDropoffRoute = [],
      activeRoute = [],
      showUserLocation = true,
      showCompass = false,
      onMapReady,
      onMapPress,
      onPanDrag,
      onUserMoveMap,
      containerStyle,
    },
    ref
  ) => {
    const mapRef = useRef<MapView | null>(null);

    const startPoint = initialPoint || pickupPoint || dropoffPoint || DEFAULT_POINT;
    const mapCars = cars || nearbyDrivers || [];

    const silverStyle = useMemo(() => {
      if (styleMode === "original") return undefined;
      return BERRIES_CLIENT_MAP_STYLE;
    }, [styleMode]);

    useImperativeHandle(ref, () => ({
      recenter() {
        const point = initialPoint || pickupPoint || dropoffPoint || DEFAULT_POINT;
        mapRef.current?.animateToRegion(regionFromPoint(point), 650);
      },

      focusPoint(point: TransportMapPoint, zoom = 16) {
        mapRef.current?.animateCamera(
          {
            center: point,
            zoom,
            pitch: 0,
            heading: 0,
          },
          { duration: 650 }
        );
      },

      focusRoute(start: TransportMapPoint, end: TransportMapPoint) {
        mapRef.current?.fitToCoordinates([start, end], {
          edgePadding: {
            top: 140,
            left: 45,
            right: 45,
            bottom: 300,
          },
          animated: true,
        });
      },

      followCar(car: TransportMapPoint, target?: TransportMapPoint | null) {
        mapRef.current?.animateCamera(
          {
            center: car,
            zoom: 17,
            pitch: 65,
            heading: target ? bearing(car, target) : 0,
          },
          { duration: 900 }
        );
      },

      animateCamera(camera, options) {
        mapRef.current?.animateCamera(
          {
            center: camera.center,
            zoom: camera.zoom ?? 16,
            pitch: camera.pitch ?? 0,
            heading: camera.heading ?? 0,
          },
          { duration: options?.duration ?? 700 }
        );
      },
    }));

    return (
      <View style={[styles.wrap, containerStyle]}>
        <MapView
          ref={mapRef}
          style={styles.map}
          provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
          initialRegion={regionFromPoint(startPoint)}
          customMapStyle={silverStyle}
          showsUserLocation={showUserLocation}
          showsCompass={showCompass}
          showsMyLocationButton={false}
          mapType="standard"
          onMapReady={onMapReady}
          onPanDrag={() => {
            onPanDrag?.();
            onUserMoveMap?.();
          }}
          onPress={(event) => {
            const coordinate = event.nativeEvent.coordinate;
            onMapPress?.({
              latitude: coordinate.latitude,
              longitude: coordinate.longitude,
            });
          }}
        >
          {pickupToDropoffRoute.length > 1 ? (
            <Polyline
              coordinates={pickupToDropoffRoute}
              strokeWidth={5}
              strokeColor="#0f67ff"
            />
          ) : null}

          {driverToPickupRoute.length > 1 ? (
            <Polyline
              coordinates={driverToPickupRoute}
              strokeWidth={4}
              strokeColor="#64748b"
            />
          ) : null}

          {activeRoute.length > 1 ? (
            <Polyline
              coordinates={activeRoute}
              strokeWidth={5}
              strokeColor="#0f67ff"
            />
          ) : null}

          {pickupPoint ? (
            <Marker coordinate={pickupPoint} title="Pickup">
              <View style={styles.pickupPin}>
                <MaterialCommunityIcons name="map-marker" size={17} color="#ffffff" />
              </View>
            </Marker>
          ) : null}

          {dropoffPoint ? (
            <Marker coordinate={dropoffPoint} title="Drop-off">
              <View style={styles.dropPin}>
                <MaterialCommunityIcons name="flag-checkered" size={15} color="#ffffff" />
              </View>
            </Marker>
          ) : null}

          {mapCars.map((car) => (
            <Marker
              key={car.id}
              coordinate={car.point}
              title={car.title || "Driver"}
              description={car.description || car.etaText || ""}
              onPress={car.onPress}
            >
              <View style={[styles.carOuter, car.active && styles.carOuterActive]}>
                <View style={styles.carInner}>
                  <MaterialCommunityIcons
                    name="car"
                    size={16}
                    color="#ffffff"
                    style={{
                      transform: [{ rotate: `${Number(car.heading || 0)}deg` }],
                    }}
                  />
                </View>
              </View>
            </Marker>
          ))}
        </MapView>
      </View>
    );
  }
);

export default TransportLiveMap;

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    backgroundColor: "#f5f7fb",
    overflow: "hidden",
  },

  map: {
    flex: 1,
  },

  pickupPin: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#16a34a",
    borderWidth: 3,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },

  dropPin: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#0f67ff",
    borderWidth: 3,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },

  carOuter: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },

  carOuterActive: {
    backgroundColor: "rgba(15,103,255,0.22)",
  },

  carInner: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#0f67ff",
    borderWidth: 2,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
});