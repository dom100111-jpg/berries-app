# Navigation System Integration Guide

## Overview
You now have professional Google Maps-like navigation components:

1. **BerriesVoiceAssistant** — Natural voice guidance with smart timing
2. **BerrieSmoothCameraController** — Smooth zoom & camera transitions
3. **BerrieSmoothCarMarker** — Smooth car rotation & movement
4. **GoogleMapsInstructionCard** — Google Maps-style top-corner instruction display

---

## Integration Steps

### 1. Add Voice Assistance to Your Navigation Screen

```typescript
import { BerriesVoiceAssistant } from "../../../src/BerriesNavigation/BerriesVoiceAssistant";

// In your screen component
const voiceRef = useRef(new BerriesVoiceAssistant({
  enabled: true,
  rate: 0.95,
  pitch: 1.0,
  volume: 1.0,
}));

// When navigation snapshot updates
useEffect(() => {
  if (navigationSnapshot) {
    voiceRef.current.processSnapshot(navigationSnapshot);
  }
}, [navigationSnapshot]);

// Allow user to toggle voice
const toggleVoice = () => {
  voiceRef.current.setEnabled(!voiceRef.current.isEnabled());
};

// Announce reroute
const handleReroute = async () => {
  await voiceRef.current.announceReroute("off_route");
};
```

---

### 2. Integrate Smooth Camera Controller

```typescript
import { BerrieSmoothCameraController } from "../../../src/BerriesNavigation/BerrieSmoothCameraController";

// Create controller
const cameraControllerRef = useRef(new BerrieSmoothCameraController({
  animationDurationMs: 850,
  minZoom: 14.5,
  maxZoom: 18.5,
  defaultZoom: 16.55,
  enableSmoothing: true,
}));

// On camera suggestion from engine
const mapViewRef = useRef(null);

cameraControllerRef.current.onUpdate((frame) => {
  if (mapViewRef.current) {
    mapViewRef.current.animateCamera({
      center: frame.center,
      zoom: frame.zoom,
      heading: frame.heading,
      pitch: frame.pitch,
      duration: 0, // Controller handles animation
    }, { duration: 850 });
  }
});

// Apply suggestion (this will smooth the zoom instead of jumping)
const applyCamera = (suggestion) => {
  cameraControllerRef.current.smoothTransitionTo(suggestion);
};
```

---

### 3. Integrate Smooth Car Marker

```typescript
import { BerrieSmoothCarMarker } from "../../../src/BerriesNavigation/BerrieSmoothCarMarker";

const carMarkerRef = useRef(new BerrieSmoothCarMarker({
  rotationSmoothingFactor: 0.4,
  positionSmoothingFactor: 0.6,
  minRotationDelta: 2,
  useDeadReckoning: true,
}));

carMarkerRef.current.onUpdate((markerState) => {
  // Update your marker UI
  setCarMarker({
    position: markerState.position,
    heading: markerState.heading,
    markerImage: markerState.markerImage,
  });
});

// Update marker on GPS update
const handleGpsUpdate = (gpsPosition) => {
  const navSnapshot = engine.updateNavigation(gpsPosition);
  const lastAnchor = navSnapshot.anchor;

  carMarkerRef.current.updateMarker({
    position: lastAnchor.markerPosition,
    heading: lastAnchor.heading,
    speed: lastAnchor.speedMps,
    isNavigating: true,
    markerImage: "navigation",
  });
};
```

---

### 4. Display Google Maps Instruction Card

```typescript
import GoogleMapsInstructionCard from "./components/GoogleMapsInstructionCard";

// In your render:
<GoogleMapsInstructionCard
  visible={isNavigating}
  sign={navigationSnapshot?.maneuver || "straight"}
  distance={navigationSnapshot?.distanceToStepMeters ? 
    formatDistance(navigationSnapshot.distanceToStepMeters) : "300 m"}
  instruction={navigationSnapshot?.instruction || "Continue"}
  roadName={navigationSnapshot?.roadName || "Route"}
  roadShield={navigationSnapshot?.roadShield}
  laneGuidance={navigationSnapshot?.laneGuidance || []}
  laneText={navigationSnapshot?.laneText}
  nextInstruction={navigationSnapshot?.nextInstruction?.instruction}
  nextDistance={navigationSnapshot?.nextInstruction?.distanceText}
/>
```

---

## Voice Guidance Features

### Announcement Distances (Like Google Maps)
- **300m away**: "In 300 meters, turn right..."
- **150m away**: "In 150 meters, turn left..."
- **75m away**: "Turn right ahead..."
- **At destination**: "Your destination is ahead" or "on the right"

### Supported Announcements
- Maneuver instructions (turn left/right, sharp turns, U-turns)
- Keep left/right lane guidance
- Roundabout instructions
- Merge instructions
- Destination arrivals
- Reroute notifications

### Voice Configuration
```typescript
voiceRef.current.configure({
  enabled: true,
  rate: 0.95,      // Speech speed (0.5-2.0)
  pitch: 1.0,      // Voice pitch (0.5-2.0)
  volume: 1.0,     // Volume (0-1.0)
  language: "en-US" // Language code
});
```

---

## Camera Smoothing Features

### Smooth Zoom Transitions
Instead of jumping from zoom 15 to 18, the camera smoothly animates over 850ms with ease-out easing.

### Smart Heading Rotation
- Always rotates in the shortest direction
- No spinning around full circles
- Smooth interpolation using ease-out cubic

### Configuration
```typescript
cameraControllerRef.current.configure({
  animationDurationMs: 850,  // Transition duration
  minZoom: 14.5,             // Closest zoom
  maxZoom: 18.5,             // Farthest zoom
  defaultZoom: 16.55,        // Default level
  enableSmoothing: true      // Enable animations
});
```

---

## Car Marker Smoothing Features

### Smooth Rotation
- Continuous smooth heading transitions
- Shortest path rotation (never spins > 180°)
- Minimum delta threshold prevents jitter

### Dead Reckoning
- Predicts position between GPS updates
- Uses heading + speed to estimate movement
- Smooth blending with actual GPS position

### Marker Image Selection
- **"navigation"**: Car moving (speed > 0.5 m/s)
- **"idle"**: Stopped or slow
- **"parked"**: Not navigating

### Configuration
```typescript
carMarkerRef.current.configure({
  rotationSmoothingFactor: 0.4,   // Heading smoothness (0-1)
  positionSmoothingFactor: 0.6,   // Position smoothness (0-1)
  minRotationDelta: 2,            // Degrees to ignore jitter
  useDeadReckoning: true          // Predict between GPS updates
});
```

---

## Asset Images

The following car marker images are available in `assets/images/`:
- `berries-car-navigation.png` — Car during navigation
- `berries-car-idle.png` — Car stopped
- `berries-car-top.png` — Top-down car view

Load these in your marker:
```typescript
const markerImage = require("../../../assets/images/berries-car-navigation.png");
<Marker
  coordinate={carMarker.position}
  rotation={carMarker.heading}
>
  <Image
    source={markerImage}
    style={{ width: 40, height: 60 }}
  />
</Marker>
```

---

## Google Maps Instruction Card Features

The `GoogleMapsInstructionCard` component displays:

✅ **Large colored sign icon** (blue for turns, red for sharp turns, amber for roundabouts)  
✅ **Distance to next maneuver** ("300 m", "150 m", "Turn ahead")  
✅ **Turn instruction** ("Turn left", "Sharp right", "Keep left")  
✅ **Road name** with optional shield for highways  
✅ **Lane guidance icons** showing which lanes are active  
✅ **Lane text** ("Use left lane", "Stay in lane")  
✅ **Next instruction preview** for upcoming turns  

---

## Complete Example

```typescript
import { useEffect, useRef, useState } from "react";
import MapView, { Marker } from "react-native-maps";
import { BerriesVoiceAssistant } from "../../../src/BerriesNavigation/BerriesVoiceAssistant";
import { BerrieSmoothCameraController } from "../../../src/BerriesNavigation/BerrieSmoothCameraController";
import { BerrieSmoothCarMarker } from "../../../src/BerriesNavigation/BerrieSmoothCarMarker";
import GoogleMapsInstructionCard from "./GoogleMapsInstructionCard";

export function NavigationScreen() {
  const mapViewRef = useRef(null);
  const voiceRef = useRef(new BerriesVoiceAssistant({ enabled: true }));
  const cameraRef = useRef(new BerrieSmoothCameraController());
  const markerRef = useRef(new BerrieSmoothCarMarker());

  const [navigationSnapshot, setNavigationSnapshot] = useState(null);
  const [carMarker, setCarMarker] = useState(null);
  const [isNavigating, setIsNavigating] = useState(false);

  // Setup camera smooth updates
  useEffect(() => {
    cameraRef.current.onUpdate((frame) => {
      mapViewRef.current?.animateCamera({
        center: frame.center,
        zoom: frame.zoom,
        heading: frame.heading,
        pitch: frame.pitch,
      });
    });

    markerRef.current.onUpdate(setCarMarker);
  }, []);

  // On GPS update
  const handleGpsUpdate = (gpsPosition) => {
    const update = engine.updateNavigation(gpsPosition);
    setNavigationSnapshot(update.snapshot);

    // Smooth camera
    if (update.snapshot.cameraSuggestion) {
      cameraRef.current.smoothTransitionTo(update.snapshot.cameraSuggestion);
    }

    // Smooth car marker
    markerRef.current.updateMarker({
      position: update.anchor.markerPosition,
      heading: update.anchor.heading,
      speed: update.anchor.speedMps,
      isNavigating: true,
      markerImage: "navigation",
    });

    // Voice guidance
    voiceRef.current.processSnapshot(update.snapshot);
  };

  return (
    <MapView ref={mapViewRef} style={styles.map}>
      <GoogleMapsInstructionCard
        visible={isNavigating}
        sign={navigationSnapshot?.maneuver}
        distance={navigationSnapshot?.distanceToStepMeters}
        instruction={navigationSnapshot?.instruction}
        roadName={navigationSnapshot?.roadName}
        roadShield={navigationSnapshot?.roadShield}
        laneGuidance={navigationSnapshot?.laneGuidance}
        laneText={navigationSnapshot?.laneText}
      />

      {carMarker && (
        <Marker coordinate={carMarker.position} rotation={carMarker.heading}>
          <Image source={require("../../../assets/images/berries-car-navigation.png")} />
        </Marker>
      )}
    </MapView>
  );
}
```

---

## Testing Checklist

- [ ] Voice plays at correct distances (300m, 150m, 75m, arrival)
- [ ] Camera zoom smoothly transitions without jumping
- [ ] Car marker rotates smoothly as you turn
- [ ] Instruction card shows correct road signs and colors
- [ ] Lane guidance displays when available
- [ ] Road shields appear for highways
- [ ] Next instruction preview shows upcoming turn
- [ ] Voice can be toggled on/off
- [ ] Reroute voice announcement works
- [ ] Car image changes based on movement state

---

## Troubleshooting

| Issue | Solution |
|-------|----------|
| Voice not playing | Check `voiceRef.current.isEnabled()` and ensure audio permissions are granted |
| Camera zoom jumps abruptly | Verify `smoothTransitionTo()` is called with duration > 0 |
| Car doesn't rotate smoothly | Check `markerRef.current.updateMarker()` is called on GPS updates |
| Instruction card not showing | Verify `isNavigating` state and valid snapshot data |
| No lane guidance | Ensure route includes lane guidance data from API |
| Jittery car position | Increase `positionSmoothingFactor` (0.6-0.8) |
| Slow car rotation | Decrease `rotationSmoothingFactor` (0.3-0.5) |

---

## Performance Tips

1. **Voice**: Queue up to 3 announcements max to prevent audio spam
2. **Camera**: Use 850ms duration for smooth but responsive transitions
3. **Markers**: Update on GPS changes, not on every frame
4. **Images**: Pre-load car marker images on navigation start
5. **Lane icons**: Only render when count < 5 to avoid clutter

Enjoy your Google Maps-like navigation! 🗺️
