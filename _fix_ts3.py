"""Fix TripService #3 - replace duplicate transitions with engine call."""

with open('src/services/TripService.ts', 'r') as f:
    content = f.read()

# Find the block from "// Validate transition" to "// Update in Supabase"
old_marker = '    // Validate transition\n    const currentStatus = normalizeTripStatus(this.currentTrip.status);\n    const allowedTransitions'
end_marker = '\n\n    // Update in Supabase'

if old_marker in content and end_marker in content:
    start = content.index(old_marker)
    end = content.index(end_marker, start)
    old_block = content[start:end + len(end_marker)]
    
    new_block = '''    // Validate transition via engine (single source of truth)
    const currentStatus = normalizeTripStatus(this.currentTrip.status);

    if (!isValidTransition(currentStatus, status)) {
      throw new Error(`Invalid transition: ${currentStatus} -> ${status}`);
    }

    // Run the engine transition (notifies all subscribers)
    const engine = getRideStateEngine();
    if (!engine.transition(status as any, note)) {
      throw new Error(`Engine rejected transition: ${currentStatus} -> ${status}`);
    }

    // Update in Supabase'''
    
    content = content.replace(old_block, new_block)
    with open('src/services/TripService.ts', 'w') as f:
        f.write(content)
    print('TripService 3/6 fixed')
else:
    print('Markers not found')
    # Debug
    idx = content.find('// Validate transition')
    if idx > 0:
        print('Found at', idx, repr(content[idx:idx+200]))
    idx2 = content.find('// Update in Supabase')
    if idx2 > 0:
        print('End marker at', idx2)
    else:
        print('End marker not found')
