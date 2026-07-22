"import re, pathlib

p = pathlib.Path(__file__).parent / 'feed.tsx'
content = p.read_text()
original = content

# 1. Remove the corrupted escaped-string block that got injected after "Dimensions,"
# Pattern: "// request service..." through "const Icon = ...;\n"
corrupted_start = content.find('Dimensions,"// request')
if corrupted_start >= 0:
    # Find the closing quote after the injected block
    search_pos = corrupted_start + 20
    # The injected string ends with 'as any;\n"'
    end_marker = 'as any;\n"'
    end_pos = content.find(end_marker, search_pos)
    if end_pos >= 0:
        end_pos += len(end_marker)
        # Also eat trailing whitespace/comma/newline junk
        while end_pos < len(content) and content[end_pos] in ' \\n\r\t,':
            end_pos += 1
        content = content[:corrupted_start + 10] + '\n' + content[end_pos:]
        print('Removed corrupted string block')

# 2. Ensure MaterialCommunityIcons import exists at top
if 'import { MaterialCommunityIcons }' not in content:
    lines = content.splitlines()
    insert_at = 0
    for i, line in enumerate(lines):
        if i >= 4 and not line.strip().startswith('//') and line.strip():
            insert_at = i
            break
    lines.insert(insert_at, 'import { MaterialCommunityIcons } from "@expo/vector-icons";')
    content = '\\n'.join(lines) + '\\n'
    print('Added MaterialCommunityIcons import')

# 3. Remove duplicate const Icon (keep only the one right after the import)
lines = content.splitlines()
icon_lines = [i for i, l in enumerate(lines) if 'const Icon = MaterialCommunityIcons' in l]
if len(icon_lines) > 1:
    # Keep the first one, remove others
    for idx in reversed(icon_lines[1:]):
        # Also remove the blank line around it
        del lines[idx]
        if idx < len(lines) and lines[idx].strip() == '':
            del lines[idx]
    content = '\\n'.join(lines) + '\\n'
    print(f'Removed {len(icon_lines) - 1} duplicate Icon declarations')

if content != original:
    p.write_text(content)
    print('✅ feed.tsx fixed')
else:
    print('No changes needed')
"