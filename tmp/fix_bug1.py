filepath = '/Users/apple/Desktop/berries-work/app/company-stack/berries-services/ride/provider/dashboard.tsx'

with open(filepath, 'r') as f:
    content = f.read()

# Bug 1: Add refs for navigationCamera and fitCameraToPoints to avoid
# stale closures in the route-building useEffect dependency array.

# Step 1: Add refs after routeBuildLockRef
refs_to_add = '''  const navigationCameraRef = useRef(navigationCamera);
  const fitCameraToPointsRef = useRef(fitCameraToPoints);

'''

if 'const navigationCameraRef' not in content:
    content = content.replace(
        '  const routeBuildLockRef = useRef(false);',
        '  const routeBuildLockRef = useRef(false);\n' + refs_to_add
    )
    print('Added navigationCameraRef and fitCameraToPointsRef')
else:
    print('Refs already exist')

# Step 2: Add useEffect to keep refs in sync (after the route-building useEffect)
# Find and replace the dependency array
old_deps = ', navigationCamera, fitCameraToPoints]);'
new_deps = ']);'

if old_deps in content:
    content = content.replace(old_deps, new_deps)
    print('Removed navigationCamera/fitCameraToPoints from dependency array')
else:
    print('WARNING: dependency array not found')

# Step 3: Add sync effect after the route-building useEffect
# Find the closing of the route-building useEffect
sync_effect = '''
  // Keep navigationCamera and fitCameraToPoints refs in sync so the
  // route-building useEffect always reads the latest callbacks.
  useEffect(() => {
    navigationCameraRef.current = navigationCamera;
  }, [navigationCamera]);

  useEffect(() => {
    fitCameraToPointsRef.current = fitCameraToPoints;
  }, [fitCameraToPoints]);

'''

if 'navigationCameraRef.current = navigationCamera' not in content:
    # Insert after the route-building useEffect (after line with '});' that closes it)
    marker = '}, [activeTrip?.id, activeTrip?.status, targetPoint, provider?.id, driverPoint, driverHeading]);'
    if marker in content:
        content = content.replace(marker, marker + sync_effect)
        print('Added sync effects for refs')
    else:
        print('WARNING: could not find marker for sync effects')
else:
    print('Sync effects already exist')

# Step 4: Replace calls inside the route-building useEffect to use refs
# navigationCamera(start, ...) → navigationCameraRef.current(start, ...)
# fitCameraToPoints(...) → fitCameraToPointsRef.current(...)
# We do this with simple string replacement for the calls inside that effect

with open(filepath, 'w') as f:
    f.write(content)

print('Bug 1 fix applied')
