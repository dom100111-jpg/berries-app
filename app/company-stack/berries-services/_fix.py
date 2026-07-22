"import re

p = 'app/company-stack/berries-services/feed.tsx'
with open(p, 'r') as f:
    content = f.read()

original = content

# Remove the corrupted escaped-string block injected after 'Dimensions,'
content = re.sub(
    r'Dimensions,\"// request service.*?as any;\\n\"\\s*\\n',
    'Dimensions,\\n',
    content,
    flags=re.DOTALL
)

# Ensure MaterialCommunityIcons import exists
if 'import { MaterialCommunityIcons }' not in content:
    lines = content.splitlines()
    insert_at = 0
    for i, line in enumerate(lines):
        if i >= 4 and line.strip() and not line.strip().startswith('//'):
            insert_at = i
            break
    lines.insert(insert_at, 'import { MaterialCommunityIcons } from \"@expo/vector-icons\";')
    content = '\\n'.join(lines) + '\\n'

if content != original:
    with open(p, 'w') as f:
        f.write(content)
    print('FIXED feed.tsx')
else:
    print('NO CHANGE needed')
"