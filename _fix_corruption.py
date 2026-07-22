import pathlib

feed = pathlib.Path("app/company-stack/berries-services/feed.tsx")
data = feed.read_bytes()

# Locate the corrupted injected string block
start_marker = b'  Dimensions,"// request'
start = data.find(start_marker)
end_marker = b'as any;\n"\n  FlatList,'
end = data.find(end_marker, start + 10)

if start >= 0 and end >= 0:
    # Replace: keep "  Dimensions," only, then jump to "\n  FlatList,"
    data = data[:start + 13] + data[end + len(end_marker) - len(b'\n  FlatList,'):]
    print("PATCHED corrupted block")

# Ensure MaterialCommunityIcons import at top
if b'import { MaterialCommunityIcons }' not in data[:800]:
    lines = data.split(b'\n')
    for i, line in enumerate(lines):
        if i >= 4 and line.strip() and not line.strip().startswith(b'//'):
            lines.insert(i, b'import { MaterialCommunityIcons } from "@expo/vector-icons";')
            break
    data = b'\n'.join(lines)
    print("ADDED MaterialCommunityIcons import")

feed.write_bytes(data)
print("DONE")