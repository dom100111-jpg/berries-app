filepath = '/Users/apple/Desktop/berries-work/app/company-stack/berries-services/ride/provider/dashboard.tsx'

with open(filepath, 'r') as f:
    lines = f.readlines()

# Step 1: Add ref after initialLoadStartedRef
ref_line = '  const initialFocusDoneRef = useRef(false);\n'
for i, line in enumerate(lines):
    if 'const initialLoadStartedRef = useRef(false);' in line:
        lines.insert(i + 1, ref_line)
        print('Added initialFocusDoneRef after line', i+1)
        break

# Step 2: Add useEffect after '}, [stopLiveLocationWatch]);'
new_effect_lines = [
    '\n',
    '  // Bug 3: Focus camera once on initial dashboard load when GPS + active trip are ready\n',
    '  useEffect(() => {\n',
    '    if (initialFocusDoneRef.current) return;\n',
    '    if (!driverPoint || !provider?.id) return;\n',
    '    if (!activeTrip && localRequests.length === 0) return;\n',
    '    initialFocusDoneRef.current = true;\n',
    '    setTimeout(() => focusMap(), 600);\n',
    '  }, [driverPoint, activeTrip?.id, localRequests.length, provider?.id, focusMap]);\n',
    '\n',
]

inserted = False
for i, line in enumerate(lines):
    if '}, [stopLiveLocationWatch]);' in line:
        for j, new_line in enumerate(new_effect_lines):
            lines.insert(i + 1 + j, new_line)
        inserted = True
        print('Added focus useEffect after line', i+1)
        break

if not inserted:
    print('FAILED to find stopLiveLocationWatch dependency')
else:
    with open(filepath, 'w') as f:
        f.writelines(lines)
    print('Bug 3 fix applied successfully')