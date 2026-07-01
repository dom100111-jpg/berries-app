// src/BerriesMap/BerriesMapController.ts
import { BerriesNavigationEngine } from "../BerriesNavigation/BerriesNavigationEngine";
// ✅ FIX: Import the missing types
import { BerriesGpsPosition, BerriesLatLng } from "../BerriesNavigation/NavigationTypes";

export class BerriesMapController {
  private engine: BerriesNavigationEngine;
  private mapRef: any; // Your map reference
  private markerRef: any; // Your car marker reference
  private routeLineRef: any; // Your route line reference
  
  constructor(engine: BerriesNavigationEngine, mapRef: any) {
    this.engine = engine;
    this.mapRef = mapRef;
  }

  // Call this on every location update (every 3-5 seconds)
  onLocationUpdate(position: BerriesGpsPosition) {
    // 1. Update engine
    const result = this.engine.updateNavigation(position);
    
    // 2. Draw route line (only if changed)
    if (result.snapshot.route?.remainingCoords) {
      this.drawRoute(result.snapshot.route.remainingCoords);
    }
    
    // 3. Move car marker
    const marker = this.engine.getVehicleMarker(position);
    if (marker && marker.coordinate) { // ✅ FIX: Ensure coordinate exists
      this.moveMarker(marker.coordinate, marker.heading);
    }
    
    // 4. Update camera (only if following)
    if (result.camera.mode === "follow") {
      this.moveCamera(result.camera.center, result.camera.heading);
    }
    
    // 5. Check reroute
    if (result.snapshot.rerouteNeeded) {
      this.triggerReroute(position);
    }
  }

  private drawRoute(coords: BerriesLatLng[]) {
    // Your map library's route drawing logic
    if (this.routeLineRef && coords.length > 0) {
      this.routeLineRef.setCoordinates(coords);
    }
  }

  private moveMarker(coordinate: BerriesLatLng, heading: number) {
    // Your map library's marker movement logic
    if (this.markerRef && coordinate) {
      this.markerRef.setCoordinate(coordinate);
      this.markerRef.setRotation(heading);
    }
  }

  private moveCamera(center: BerriesLatLng, heading: number) {
    // Your map library's camera logic
    if (this.mapRef && center) {
      this.mapRef.animateCamera({
        center,
        heading,
        zoom: 16,
      });
    }
  }

  private triggerReroute(position: BerriesGpsPosition) {
    // Call your reroute API here
    if (this.engine.getRoute()?.destination) {
      this.engine.reroute(position, this.engine.getRoute()!.destination);
    }
  }
}