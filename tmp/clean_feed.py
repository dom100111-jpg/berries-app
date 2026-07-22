import sys

path = '/Users/apple/Desktop/berries-work/app/company-stack/berries-services/feed.tsx'
with open(path, 'rb') as f:
    data = f.read()

# The corrupted block starts at b'  Dimensions,"'. After "  Dimensions," we should jump to "\n  FlatList,"
# Current hex: 0x2f0: Dimensions,"// request service... through 0x428: as any;"\n  FlatList,

marker = b'  Dimensions,"'
idx = data.find(marker)
if idx >= 0:
    # Find the closing of the injected string: 'as any;\n"\n  FlatList,'
    end_marker = b'as any;\n"\n  FlatList,'
    end_idx = data.find(end_marker, idx)
    if end_idx >= 0:
        # Keep "  Dimensions," (13 bytes) then append "\n  FlatList,"
        data = data[:idx + 13] + b'\n  FlatList,' + data[end_idx + len(end_marker):]
        print("FIXED: Removed corrupted block", file=sys.stderr)
    else:
        print("ERROR: Could not find end marker", file=sys.stderr)
else:
    print("ERROR: Could not find start marker", file=sys.stderr)

# Also ensure MaterialCommunityIcons import is at the top
if b'import { MaterialCommunityIcons }' not in data:
    # Insert after comment header (after the last // line)
    lines = data.split(b'\n')
    insert_at = 0
    for i, line in enumerate(lines):
        if i >= 4 and line.strip() and not line.strip().startswith(b'//'):
            insert_at = i
            break
    lines.insert(insert_at, b'import { MaterialCommunityIcons } from "@expo/vector-icons";')
    data = b'\n'.join(lines)
    print("FIXED: Added MaterialCommunityIcons import", file=sys.stderr)

with open(path, 'wb') as f:
    f.write(data)

print("DONE")