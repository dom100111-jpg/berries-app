# Berries Navigation Professional Engine V8

This engine version is built around one live navigation heartbeat instead of screen-driven routing.

## Main additions

- `BerriesLiveNavigationSession.ts`
  - Feed this with every GPS update.
  - It updates car/route/camera immediately from local calculations.
  - It performs reroute in the background so the UI does not freeze.
  - It keeps the current route visible if Google reroute fails.

## Important fixes

- `RouteEngine.ts`
  - Uses Google Routes API as the production route provider.
  - Stops silently falling back to legacy Directions API, which caused the Legacy API popup.
  - Adds request timeout so reroute cannot hang forever.

- `BerriesMapLayerManager.ts`
  - Reading render package no longer notifies React.
  - Layer updates are coalesced asynchronously.
  - Avoids maximum update depth loops and repeated map re-renders.

- `BerriesMapPaddingProvider.ts`
  - Padding notifications are coalesced asynchronously.
  - Avoids setState during render/effect loops.

## Screen integration rule

Screens should not directly control navigation state. The driver screen should create one session:

```ts
const sessionRef = useRef(new BerriesLiveNavigationSession());
```

When a route is accepted/built:

```ts
await sessionRef.current.start(route, currentGpsPoint);
```

On every GPS update:

```ts
sessionRef.current.updatePosition(gpsPoint);
```

For map drag:

```ts
sessionRef.current.onUserGesture();
```

For recenter:

```ts
sessionRef.current.recenter();
```

The screen should render from `session.getState()` and from the existing CameraDirector/LayerManager output.

## What this fixes first

- Prevents route request freezes from blocking the UI.
- Prevents repeated layer listener loops.
- Prevents legacy Directions fallback from triggering Google legacy API errors.
- Gives the project a real live navigation session that can become the only owner of reroute timing.

## Still needed in screens

The screens must be updated to use `BerriesLiveNavigationSession` instead of calling `engine.updateAndMaybeReroute()` directly from render/effects. That is the next screen integration step.
