import sys

path = '/Users/apple/Desktop/berries-work/app/company-stack/berries-services/feed.tsx'
with open(path, 'r') as f:
    content = f.read()

# The corrupted block starts with '  Dimensions,"// request service' and ends after 'as any;\n"'
# We need to remove the entire injected string literal
start_marker = '  Dimensions,"// request service'
end_marker = 'as any;\n"\n'

start_idx = content.find(start_marker)
if start_idx >= 0:
    # Find the closing of this injected string
    end_idx = content.find(end_marker, start_idx)
    if end_idx >= 0:
        end_idx += len(end_marker)
        # Remove the entire injected block
        content = content[:start_idx] + '  Dimensions,\n' + content[end_idx:]
        print("REMOVED corrupted block", file=sys.stderr)

# Now ensure the import is at the top
lines = content.splitlines()

# Remove any stray 'import { MaterialCommunityIcons }' lines
filtered = [l for l in lines if 'import { MaterialCommunityIcons }' not in l]

# Remove stray 'const Icon = MaterialCommunityIcons' if duplicated
icon_lines = [i for i, l in enumerate(filtered) if l.strip() == 'const Icon = MaterialCommunityIcons as any;']
if len(icon_lines) > 1:
    for idx in reversed(icon_lines[1:]):
        del filtered[idx]
        if idx < len(filtered) and filtered[idx].strip() == '':
            del filtered[idx]
    print(f"REMOVED {len(icon_lines)-1} duplicate Icon lines", file=sys.stderr)

# Insert import at the right spot (after comment header, before other imports)
insert_at = 0
for i, line in enumerate(filtered):
    if i >= 4 and line.strip() and not line.strip().startswith('//'):
        insert_at = i
        break

filtered.insert(insert_at, 'import { MaterialCommunityIcons } from "@expo/vector-icons";')
print(f"INSERTED import at line {insert_at}", file=sys.stderr)

content = '\n'.join(filtered) + '\n'

# Ensure no remnant of the corrupted block remains
if 'Dimensions,"// request' in content:
    print("ERROR: Corrupted block still present!", file=sys.stderr)
else:
    print("CLEAN - no corrupted blocks found", file=sys.stderr)

with open(path, 'w') as f:
    f.write(content)

print("DONE")