import sys

filepath = '/Users/apple/Desktop/berries-work/app/company-stack/berries-services/ride/provider/dashboard.tsx'

with open(filepath, 'r') as f:
    content = f.read()

changes = []

# ============================================================
# FIX 1: Add auto-resume timer ref near other refs
# ============================================================
old_ref = '  const statusLockRef = useRef(false);'
new_ref = '  const statusLockRef = useRef(false);\n  const _panResumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);'

if '_panResumeTimerRef' not in content:
    content = content.replace(old_ref, new_ref, 1)
    changes.append('Added _panResumeTimerRef')

# ============================================================
# FIX 2: Modify onPanDrag to add auto-resume timer during navigation
# ============================================================
old_pan = '''onPanDrag={() => {
          // ✅ FIX #2 / #3: Mark free mode but camera director handles the gesture state.
          // The followDriverRef is gated — but recenterMap() and reroutes will restore it.
          followDriverRef.current = false;
          cameraDirectorRef.current.onUserGesture();
          navigationEngineRef.current.onUserGesture();
          if (liveSessionRef.current) {
            liveSessionRef.current.onUserGesture();
          }
          setFollowingDriver(false);
        }}'''

new_pan = '''onPanDrag={() => {
          followDriverRef.current = false;
          cameraDirectorRef.current.onUserGesture();
          navigationEngineRef.current.onUserGesture();
          if (liveSessionRef.current) {
            liveSessionRef.current.onUserGesture();
          }
          setFollowingDriver(false);
          // Auto-resume camera follow during active navigation after 5 seconds
          // of no user interaction — matches Google Maps / Waze behavior.
          if (navigationStartedRef.current) {
            if (_panResumeTimerRef.current) {
              clearTimeout(_panResumeTimerRef.current);
            }
            _panResumeTimerRef.current = setTimeout(() => {
              _panResumeTimerRef.current = null;
              recenterMap();
            }, 5000);
          }
        }}'''

if old_pan in content:
    content = content.replace(old_pan, new_pan, 1)
    changes.append('Modified onPanDrag with auto-resume timer')
else:
    # Try without the comment
    alt_old_pan = '''onPanDrag={() => {
          // ✅ FIX #2 / #3: Mark free mode but camera director handles the gesture state.
          // The followDriverRef is gated'''
    if alt_old_pan in content:
        changes.append('Found alt pan pattern - needs manual edit')
    else:
        changes.append('WARNING: onPanDrag pattern not found')

# ============================================================
# FIX 3: On reroute, immediately reposition camera
# ============================================================
old_reroute = '''        // ✅ FIX #2: Auto-resume camera follow after reroute completes
        followDriverRef.current = true;
        setFollowingDriver(true);
        navigationControlsEngineRef.current.recenter();
        cameraDirectorRef.current.recenter();
        // ✅ FIX #3: Also recenter the live session
        if (liveSessionRef.current) {
          liveSessionRef.current.recenter();
        }'''

new_reroute = '''        // Auto-resume camera follow after reroute completes.
        followDriverRef.current = true;
        setFollowingDriver(true);
        navigationControlsEngineRef.current.recenter();
        cameraDirectorRef.current.recenter();
        if (liveSessionRef.current) {
          liveSessionRef.current.recenter();
        }
        // Immediately reposition camera to show the new route ahead —
        // don't wait for the next GPS tick.
        const anchorNow = carAnchorRef.current;
        const camPoint = anchorNow?.markerPosition || driverPointRef.current;
        if (camPoint) {
          navigationCamera(camPoint, anchorNow?.heading ?? driverHeading, 600, true);
        }'''

if old_reroute in content:
    content = content.replace(old_reroute, new_reroute, 1)
    changes.append('Added immediate camera reposition on reroute')
else:
    changes.append('WARNING: reroute pattern not found')

# ============================================================
# FIX 4: Add refs for navigationCamera and fitCameraToPoints (Bug 1)
# ============================================================
old_build_lock = '  const routeBuildLockRef = useRef(false);'
new_build_lock = ('  const routeBuildLockRef = useRef(false);\n'
                  '  const navigationCameraRef = useRef(navigationCamera);\n'
                  '  const fitCameraToPointsRef = useRef(fitCameraToPoints);')

if 'const navigationCameraRef' not in content:
    content = content.replace(old_build_lock, new_build_lock, 1)
    changes.append('Added navigationCameraRef and fitCameraToPointsRef')

# ============================================================
# FIX 5: Fix dependency array of route-building useEffect
# ============================================================
old_deps = ', navigationCamera, fitCameraToPoints]);'
new_deps = ']);'

if old_deps in content:
    content = content.replace(old_deps, new_deps, 1)
    changes.append('Fixed route-building useEffect dependency array')
else:
    changes.append('WARNING: dependency array not found')

# ============================================================
# FIX 6: Add sync useEffect for the refs
# ============================================================
# Find the closing of the route-building useEffect and add sync effects after it
old_close = '}, [activeTrip?.id, activeTrip?.status, targetPoint, provider?.id, driverPoint, driverHeading]);'
sync_block = ('\n'
              '  // Keep callback refs synchronized so the route-building useEffect\n'
              '  // always reads the latest functions without stale-closure re-renders.\n'
              '  useEffect(() => {\n'
              '    navigationCameraRef.current = navigationCamera;\n'
              '  }, [navigationCamera]);\n'
              '\n'
              '  useEffect(() => {\n'
              '    fitCameraToPointsRef.current = fitCameraToPoints;\n'
              '  }, [fitCameraToPoints]);\n')

if old_close in content and 'navigationCameraRef.current = navigationCamera' not in content:
    content = content.replace(old_close, old_close + sync_block, 1)
    changes.append('Added sync useEffect blocks for refs')

# ============================================================
# FIX 7: Cancel auto-resume timer on cleanup
# ============================================================
# Find the cleanup in the initial load useEffect
old_cleanup = '    return () => stopLiveLocationWatch();'
new_cleanup = ('    return () => {\n'
               '      stopLiveLocationWatch();\n'
               '      if (_panResumeTimerRef.current) {\n'
               '        clearTimeout(_panResumeTimerRef.current);\n'
               '        _panResumeTimerRef.current = null;\n'
               '      }\n'
               '    };')

if old_cleanup in content and '_panResumeTimerRef.current' not in content:
    content = content.replace(old_cleanup, new_cleanup, 1)
    changes.append('Added timer cleanup on unmount')

# ============================================================
# Write the result
# ============================================================
with open(filepath, 'w') as f:
    f.write(content)

print('Changes applied:', ', '.join(changes) if changes else 'NONE')
