import re

filepath = '/Users/apple/Desktop/berries-work/app/company-stack/berries-services/ride/provider/dashboard.tsx'

with open(filepath, 'r') as f:
    lines = f.readlines()

changes_made = []

# ============================================================
# BUG 1: Add refs for navigationCamera and fitCameraToPoints
# ============================================================
for i, line in enumerate(lines):
    if '  const routeBuildLockRef = useRef(false);' in line and 'navigationCameraRef' not in ''.join(lines[i:i+3]):
        refs = [
            '  const navigationCameraRef = useRef(navigationCamera);\n',
            '  const fitCameraToPointsRef = useRef(fitCameraToPoints);\n',
        ]
        lines[i+1:i+1] = refs
        changes_made.append('Added navCamera/FitCamera refs')
        break

# ============================================================
# BUG 1: Fix dependency array
# ============================================================
for i, line in enumerate(lines):
    if ', navigationCamera, fitCameraToPoints]);' in line:
        lines[i] = line.replace(', navigationCamera, fitCameraToPoints]);', ']);')
        changes_made.append('Fixed dependency array')
        break

# ============================================================
# BUG 1: Add sync useEffect blocks
# ============================================================
for i, line in enumerate(lines):
    if '}, [activeTrip?.id, activeTrip?.status, targetPoint, provider?.id, driverPoint, driverHeading]);' in line:
        sync = [
            '\n',
            '  // Keep callback refs synchronized so the route-building useEffect\n',
            '  // always reads the latest functions without stale-closure re-renders.\n',
            '  useEffect(() => {\n',
            '    navigationCameraRef.current = navigationCamera;\n',
            '  }, [navigationCamera]);\n',
            '\n',
            '  useEffect(() => {\n',
            '    fitCameraToPointsRef.current = fitCameraToPoints;\n',
            '  }, [fitCameraToPoints]);\n',
        ]
        lines[i+1:i+1] = sync
        changes_made.append('Added sync effects')
        break

# ============================================================
# CAMERA AUTO-RECOVER: Add auto-resume following timer during nav
# ============================================================
# We need:
# 1. A ref for the auto-resume timer
# 2. A function to start the auto-resume timer
# 3. Call the timer in onPanDrag during active navigation

# Find the onPanDrag handler
pan_drag_start = None
for i, line in enumerate(lines):
    if 'onPanDrag={() => {' in line:
        pan_drag_start = i
        break

if pan_drag_start:
    # Find the closing of onPanDrag
    pan_drag_end = None
    for i in range(pan_drag_start, min(pan_drag_start + 15, len(lines))):
        if i > pan_drag_start and '}}' in lines[i] and 'onPanDrag' not in lines[i]:
            pan_drag_end = i
            break

    if pan_drag_end:
        # Replace the onPanDrag body to add auto-resume timer
        old_body = ''.join(lines[pan_drag_start:pan_drag_end+1])
        
        new_body = '''onPanDrag={() => {
          followDriverRef.current = false;
          cameraDirectorRef.current.onUserGesture();
          navigationEngineRef.current.onUserGesture();
          if (liveSessionRef.current) {
            liveSessionRef.current.onUserGesture();
          }
          setFollowingDriver(false);
          // Auto-resume camera follow during active navigation after 6 seconds
          // of no user interaction (matches Google Maps / Waze behavior).
          if (navigationStartedRef.current && _autoResumeTimerRef.current === null) {
            _autoResumeTimerRef.current = setTimeout(() => {
              _autoResumeTimerRef.current = null;
              recenterMap();
            }, 6000);
          }
        }}
'''
        
        # Replace in the lines list
        lines[pan_drag_start:pan_drag_end+1] = new_body.split('\n')
        changes_made.append('Added auto-resume timer in onPanDrag')

# ============================================================
# Add _autoResumeTimerRef declaration
# ============================================================
for i, line in enumerate(lines):
    if '  const routeBuildLockRef = useRef(false);' in line:
        # Add after the existing refs we may have already added
        insert_pos = i + 1
        # Check if we already added navigationCameraRef
        if i+1 < len(lines) and 'navigationCameraRef' in lines[i+1]:
            insert_pos = i + 3  # After both refs we added
        lines.insert(insert_pos, '  const _autoResumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);\n')
        changes_made.append('Added _autoResumeTimerRef')
        break

# ============================================================
# Write changes
# ============================================================
with open(filepath, 'w') as f:
    f.writelines(lines)

print('Changes applied:', ', '.join(changes_made) if changes_made else 'NONE')
