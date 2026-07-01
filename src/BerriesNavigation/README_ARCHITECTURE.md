# Berries Navigation Architecture

This engine folder is designed for the Uber Carbon-style map architecture:

- `MapView` is background only.
- `BerriesMapLayerManager` owns markers, pins, route polylines, driver car images, and exclusive layers.
- `BerriesMapPaddingProvider` owns safe visible map padding from top cards, bottom cards, and floating buttons.
- `BerriesCameraDirector` is the only layer that should call `animateCamera` or `fitToCoordinates`.
- `BerriesNavigationEngine` calculates navigation state, route progress, turns, off-route, and reroute state.
- Screens should call engine/director methods, not directly control the map.

Screen integration rule:

Do not call these directly from dashboard/request/trip screens after integration:

```ts
mapRef.current?.animateCamera(...)
mapRef.current?.fitToCoordinates(...)
mapRef.current?.animateToRegion(...)
```

Use `BerriesCameraDirector` instead.
