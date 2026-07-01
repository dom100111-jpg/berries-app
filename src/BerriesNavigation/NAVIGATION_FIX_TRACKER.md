# Berries Navigation Fix Tracker

## Architecture rule

One navigation brain. No legacy engines.

```txt
GPS
→ BerriesMotionEngine
→ BerriesCarAnchorEngine
→ BerriesNavigationEngine
→ BerriesCameraControlEngine / BerriesDriverCameraEngine
→ screen map
```

## Phase 2A completed in this ZIP

### BerriesMotionEngine.ts
- Added Kalman-style latitude/longitude filtering.
- Added signal-quality scoring: poor / fair / good.
- Added short prediction / dead-reckoning when GPS accuracy is poor.
- Keeps heading and speed smoothed so the SUV does not spin or jump.

### BerriesCarAnchorEngine.ts
- Keeps the car marker as the navigation anchor.
- Keeps the route starting under the car.
- Snaps to route geometry while driving.
- Produces remaining route and traveled route.
- Produces off-route / missed-turn / passed-target reroute reasons.

### RouteEngine.ts
- Upgraded route progress from nearest-point-only to projection-on-segment.
- Remaining route now starts from the projected vehicle point.
- Traveled route ends at the projected vehicle point.
- Added route intelligence helper:
  - off-route warning after 15 m
  - reroute candidate after 35 m
  - force reroute after 60 m
- Keeps Google Routes API first, Google Directions fallback second, mock fallback last.

### BerriesNavigationEngine.ts
- Uses Motion + CarAnchor together as the single navigation brain.
- Snapshot now includes ETA confidence, ETA reason, off-route meters, snapped status, and route progress.
- Remaining duration now comes from BerriesETAEngine instead of a simple distance ratio.

### BerriesETAEngine.ts
- Added DeepETA-style heuristic ETA.
- Uses route duration, remaining distance, live speed, traffic level, turn penalties, stop penalties, and road alerts.
- This is not trained ML yet. It is the replaceable ETA layer before real trip-history ML.

### BerriesSpatialIndexEngine.ts
- Added H3-style hex bucket engine for nearby driver matching.
- No native H3 dependency yet.
- Later this can be replaced with true backend H3 indexing.

## Still later, after screens/backend

1. Connect customer request map to one customer engine instance.
2. Connect driver dashboard map to one driver engine instance.
3. Replace local hex buckets with backend H3 cells.
4. Replace heuristic ETA with trained DeepETA after enough completed trip history.
