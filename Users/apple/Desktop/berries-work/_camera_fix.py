filepath = '/Users/apple/Desktop/berries-work/app/company-stack/berries-services/ride/provider/dashboard.tsx'

with open(filepath, 'r') as f:
    content = f.read()

changes = []

# ============================================================
# FIX 1: Add auto-resume timer ref
# ============================================================
old_ref = '  const statusLockRef = useRef(false);'
new_ref = '  const statusLockRef = useRef(false);\n  const _panResumeTimerRef = useRef(null);'

if '_panResumeTimerRef' not in content:
    content = content.replace(old_ref, new_ref, 1)
    changes.append('Added _panResumeTimerRef')

# ============================================================
# FIX 2: Modify onPanDrag with auto-resume timer
# ============================================================
old_pan = ("onPanDrag={() => {\n"
           "          // ✅ FIX #2 / #3: Mark free mode but camera director handles the gesture state.\n"
           "          // The followDriverRef is gated — but recenterMap() and reroutes will restore it.\n"
           "          followDriverRef.current = false;\n"
           "          cameraDirectorRef.current.onUserGesture();\n"
           "          navigationEngineRef.current.onUserGesture();\n"
           "          if (liveSessionRef.current) {\n"
           "            liveSessionRef.current.onUserGesture();\n"
           "          }\n"
           "          setFollowingDriver(false);\n"
           "        }}")

new_pan = ("onPanDrag={() => {\n"
           "          followDriverRef.current = false;\n"
           "          cameraDirectorRef.current.onUserGesture();\n"
           "          navigationEngineRef.current.onUserGesture();\n"
           "          if (liveSessionRef.current) {\n"
           "            liveSessionRef.current.onUserGesture();\n"
           "          }\n"
           "          setFollowingDriver(false);\n"
           "          // Auto-resume camera follow during active nav after 5s of no interaction\n"
           "          if (navigationStartedRef.current) {\n"
           "            if (_panResumeTimerRef.current) clearTimeout(_panResumeTimerRef.current);\n"
           "            _panResumeTimerRef.current = setTimeout(() => {\n"
           "              _panResumeTimerRef.current = null;\n"
           "              recenterMap();\n"
           "            }, 5000);\n"
           "          }\n"
           "        }}")

if old_pan in content:
    content = content.replace(old_pan, new_pan, 1)
    changes.append('Modified onPanDrag with auto-resume')
else:
    changes.append('WARN: onPanDrag pattern not found')

# ============================================================
# FIX 3: On reroute, immediately reposition camera
# ============================================================
old_reroute = ("        // ✅ FIX #2: Auto-resume camera follow after reroute completes\n"
               "        followDriverRef.current = true;\n"
               "        setFollowingDriver(true);\n"
               "        navigationControlsEngineRef.current.recenter();\n"
               "        cameraDirectorRef.current.recenter();\n"
               "        // ✅ FIX #3: Also recenter the live session\n"
               "        if (liveSessionRef.current) {\n"
               "          liveSessionRef.current.recenter();\n"
               "        }")

new_reroute = ("        // Auto-resume camera follow + reposition immediately after reroute\n"
               "        followDriverRef.current = true;\n"
               "        setFollowingDriver(true);\n"
               "        navigationControlsEngineRef.current.recenter();\n"
               "        cameraDirectorRef.current.recenter();\n"
               "        if (liveSessionRef.current) {\n"
               "          liveSessionRef.current.recenter();\n"
               "        }\n"
               "        // Immediately snap camera to show new route — don't wait for next GPS tick\n"
               "        const anchorNow = carAnchorRef.current;\n"
               "        const camPt = anchorNow?.markerPosition || driverPointRef.current;\n"
               "        if (camPt) {\n"
               "          navigationCamera(camPt, anchorNow?.heading ?? driverHeading, 600, true);\n"
               "        }")

if old_reroute in content:
    content = content.replace(old_reroute, new_reroute, 1)
    changes.append('Added immediate camera reposition on reroute')
else:
    changes.append('WARN: reroute pattern not found')

# ============================================================
# FIX 4: Add refs for navigationCamera and fitCameraToPoints
# ============================================================
old_build = '  const routeBuildLockRef = useRef(false);'
new_build = ('  const routeBuildLockRef = useRef(false);\n'
             '  const navigationCameraRef = useRef(navigationCamera);\n'
             '  const fitCameraToPointsRef = useRef(fitCameraToPoints);')

if 'const navigationCameraRef' not in content:
    content = content.replace(old_build, new_build, 1)
    changes.append('Added navigationCameraRef and fitCameraToPointsRef')

# ============================================================
# FIX 5: Fix dependency array
# ============================================================
old_deps = ', navigationCamera, fitCameraToPoints]);'
new_deps = ']);'

if old_deps in content:
    content = content.replace(old_deps, new_deps, 1)
    changes.append('Fixed dependency array')

# ============================================================
# FIX 6: Add sync useEffect blocks
# ============================================================
old_close = '}, [activeTrip?.id, activeTrip?.status, targetPoint, provider?.id, driverPoint, driverHeading]);'
sync_block = ("\n"
              "  // Keep callback refs in sync so route-building effect always reads latest\n"
              "  useEffect(() => {\n"
              "    navigationCameraRef.current = navigationCamera;\n"
              "  }, [navigationCamera]);\n"
              "\n"
              "  useEffect(() => {\n"
              "    fitCameraToPointsRef.current = fitCameraToPoints;\n"
              "  }, [fitCameraToPoints]);\n")

if old_close in content and 'navigationCameraRef.current = navigationCamera' not in content:
    content = content.replace(old_close, old_close + sync_block, 1)
    changes.append('Added sync useEffect blocks')

# ============================================================
# Write result
# ============================================================
with open(filepath, 'w') as f:
    f.write(content)

print('Changes:', ', '.join(changes) if changes else 'NONE')
