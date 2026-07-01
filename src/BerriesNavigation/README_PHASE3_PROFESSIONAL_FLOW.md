# Berries Navigation Phase 3 Professional Flow

This package keeps only the clean Berries navigation stack. No legacy engines were added back.

## What changed

1. Professional recenter camera transition
- Dragging the map keeps the camera in free mode.
- Recenter now glides from free mode into a closer driving camera instead of jumping.
- Camera zoom, pitch, heading, and look-ahead are smoothed during the transition.

2. Real route provider requirement
- RouteEngine now requires a real Google route provider key.
- It no longer silently falls back to a fake/mock route when Google fails.
- If routing fails, the app should show the real route error instead of drawing a fake hardcoded route.

3. Google-style route choices
- RouteEngine requests Google alternatives.
- The engine exposes route choices through getRouteChoices().
- The active route can be switched through selectRouteAlternative().
- Only real Google-returned alternatives are shown. The engine does not invent fake routes.

4. Engine-level reroute replacement
- BerriesNavigationEngine now has updateAndMaybeReroute().
- When off-route is detected and cooldown allows, the engine rebuilds the route from the current car position.
- The old route is replaced, step index resets, and camera recenters smoothly.

5. Active route freshness
- Navigation snapshots now keep remainingCoords and traveledCoords on the active route object.
- Screens reading engine.getRoute() should stop drawing stale route geometry after movement.

## Important screen integration rule

For automatic rerouting, the driver screen should prefer:

await navigationEngine.updateAndMaybeReroute(currentGps)

instead of only:

navigationEngine.update(currentGps)

The normal update() method still works, but it only calculates the state. updateAndMaybeReroute() calculates state and replaces the route when needed.

## Route choice integration rule

Before navigation starts, build the route and ask the engine for choices:

const route = await navigationEngine.buildRoute(origin, destination)
const choices = navigationEngine.getRouteChoices(route)

When the driver chooses a route:

navigationEngine.setRoute(route)
navigationEngine.selectRouteAlternative(choice.id)
navigationEngine.startNavigation(navigationEngine.getRoute())

## Production note

This package does not include trained DeepETA machine learning because real ML needs completed trip history. The ETA engine remains a production heuristic ETA brain until your backend has enough historical trips to train a model.
