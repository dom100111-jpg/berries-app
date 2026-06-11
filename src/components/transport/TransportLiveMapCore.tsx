// src/components/transport/TransportLiveMap.tsx

import React, { forwardRef, useImperativeHandle, useMemo, useRef } from "react";
import {
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from "react-native";
import MapView, { Marker, Polyline, PROVIDER_GOOGLE, Region } from "react-native-maps";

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

function isValidPoint(point?: TransportMapPoint | null) {
  if (!point) return false;
  if (!Number.isFinite(point.latitude)) return false;
  if (!Number.isFinite(point.longitude)) return false;
  if (Math.abs(point.latitude) > 90) return false;
  if (Math.abs(point.longitude) > 180) return false;
  if (point.latitude === 0 && point.longitude === 0) return false;
  return true;
}

function safePoint(point?: TransportMapPoint | null) {
  return isValidPoint(point) ? point : null;
}

function makeRegion(point: TransportMapPoint): Region {
  return {
    latitude: point.latitude,
    longitude: point.longitude,
    latitudeDelta: 0.018,
    longitudeDelta: 0.018,
  };
}

function bearing(a: TransportMapPoint, b: TransportMapPoint) {
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);

  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function routeCenter(a: TransportMapPoint, b: TransportMapPoint): TransportMapPoint {
  return {
    latitude: a.latitude + (b.latitude - a.latitude) * 0.35,
    longitude: a.longitude + (b.longitude - a.longitude) * 0.35,
  };
}

const TransportLiveMap = forwardRef<TransportLiveMapHandle, Props>(
  (
    {
      initialPoint,
      pickupPoint,
      dropoffPoint,
      nearbyDrivers = [],
      cars = [],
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

    const allCars = useMemo(() => (cars.length ? cars : nearbyDrivers), [cars, nearbyDrivers]);

    const startPoint = useMemo(() => {
      return (
        safePoint(initialPoint) ||
        safePoint(pickupPoint) ||
        safePoint(allCars[0]?.point) ||
        DEFAULT_POINT
      );
    }, [initialPoint, pickupPoint, allCars]);

    const safeDriverToPickupRoute = useMemo(
      () => driverToPickupRoute.filter(isValidPoint),
      [driverToPickupRoute]
    );

    const safePickupToDropoffRoute = useMemo(
      () => pickupToDropoffRoute.filter(isValidPoint),
      [pickupToDropoffRoute]
    );

    const safeActiveRoute = useMemo(
      () => activeRoute.filter(isValidPoint),
      [activeRoute]
    );

    useImperativeHandle(ref, () => ({
      recenter() {
        mapRef.current?.animateToRegion(makeRegion(startPoint), 900);
      },

      focusPoint(point, zoom = 17) {
        if (!isValidPoint(point)) return;

        mapRef.current?.animateCamera(
          {
            center: point,
            zoom,
            pitch: 0,
            heading: 0,
          },
          { duration: 900 }
        );
      },

      focusRoute(start, end) {
        if (!isValidPoint(start) || !isValidPoint(end)) return;

        mapRef.current?.animateCamera(
          {
            center: routeCenter(start, end),
            heading: bearing(start, end),
            pitch: 45,
            zoom: 15.8,
          },
          { duration: 1000 }
        );
      },

      followCar(car, target) {
        if (!isValidPoint(car)) return;

        const safeTarget = safePoint(target);

        mapRef.current?.animateCamera(
          {
            center: safeTarget ? routeCenter(car, safeTarget) : car,
            heading: safeTarget ? bearing(car, safeTarget) : 0,
            pitch: 50,
            zoom: 17,
          },
          { duration: 750 }
        );
      },

      animateCamera(camera, options) {
        if (!isValidPoint(camera.center)) return;

        mapRef.current?.animateCamera(
          {
            center: camera.center,
            zoom: camera.zoom ?? 16,
            pitch: camera.pitch ?? 0,
            heading: camera.heading ?? 0,
          },
          { duration: options?.duration ?? 900 }
        );
      },
    }));

    return (
      <View style={styles.wrap}>
        <MapView
          ref={mapRef}
          provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
          style={styles.map}
          initialRegion={makeRegion(startPoint)}
          mapType="standard"
          showsUserLocation={false}
          showsMyLocationButton={false}
          showsCompass={showCompass}
          loadingEnabled
          onMapReady={onMapReady}
          onPanDrag={() => {
            onPanDrag?.();
            onUserMoveMap?.();
          }}
          onPress={(event) => {
            onMapPress?.(event.nativeEvent.coordinate);
          }}
        >
          {safeDriverToPickupRoute.length >= 2 ? (
            <Polyline coordinates={safeDriverToPickupRoute} strokeWidth={6} strokeColor="#2563eb" />
          ) : null}

          {safePickupToDropoffRoute.length >= 2 ? (
            <Polyline coordinates={safePickupToDropoffRoute} strokeWidth={7} strokeColor="#111827" />
          ) : null}

          {safeActiveRoute.length >= 2 ? (
            <Polyline coordinates={safeActiveRoute} strokeWidth={8} strokeColor="#2563eb" />
          ) : null}

          {safePoint(pickupPoint) ? (
            <Marker coordinate={pickupPoint as TransportMapPoint} title="Pickup">
              <View style={styles.pickupPin}>
                <View style={styles.pickupDot} />
              </View>
            </Marker>
          ) : null}

          {safePoint(dropoffPoint) ? (
            <Marker coordinate={dropoffPoint as TransportMapPoint} title="Drop-off">
              <View style={styles.dropoffPin}>
                <View style={styles.dropoffDot} />
              </View>
            </Marker>
          ) : null}

          {allCars.filter((car) => isValidPoint(car.point)).map((car) => (
            <Marker
              key={car.id}
              coordinate={car.point}
              title={car.title || "Driver"}
              description={car.description}
              anchor={{ x: 0.5, y: 0.5 }}
              zIndex={car.active ? 50 : 20}
            >
              <Pressable onPress={car.onPress} hitSlop={10}>
                <View style={styles.carOuter}>
                  <View style={[styles.vehicleMarker, car.active && styles.vehicleMarkerActive]}>
                    <Text style={styles.vehicleMarkerIcon}>🚘</Text>
                  </View>
                  {!!car.etaText ? (
                    <View style={styles.etaPill}>
                      <Text style={styles.etaText}>{car.etaText}</Text>
                    </View>
                  ) : null}
                </View>
              </Pressable>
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
    backgroundColor: "#e5e7eb",
    overflow: "hidden",
  },

  map: {
    flex: 1,
  },

  pickupPin: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#ffffff",
    borderWidth: 4,
    borderColor: "#111827",
    alignItems: "center",
    justifyContent: "center",
  },

  pickupDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#111827",
  },

  dropoffPin: {
    width: 34,
    height: 34,
    borderRadius: 6,
    backgroundColor: "#111827",
    borderWidth: 4,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },

  dropoffDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#ffffff",
  },

  carOuter: {
    alignItems: "center",
  },

  vehicleMarker: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#d1d5db",
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },

  vehicleMarkerActive: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderColor: "#111827",
    borderWidth: 2,
  },

  vehicleMarkerIcon: {
    fontSize: 18,
  },

  etaPill: {
    marginTop: 2,
    backgroundColor: "#111827",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },

  etaText: {
    color: "#ffffff",
    fontSize: 9,
    fontWeight: "900",
  },
});