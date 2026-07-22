"import os
import re

fixed = 0
already_ok = 0

for root, dirs, files in os.walk('app'):
    if 'node_modules' in root:
        continue
    for f in files:
        if not (f.endswith('.tsx') or f.endswith('.ts')):
            continue
        filepath = os.path.join(root, f)
        parts = filepath.split('/')
        dir_depth = len(parts) - 1
        correct_prefix = '../' * dir_depth + 'assets/'

        try:
            with open(filepath, 'r') as fh:
                content = fh.read()
        except:
            continue

        original = content

        # Fix both require("../assets/...") and from "../assets/..." patterns
        def repl_require(m):
            subpath = m.group(1)
            return 'require("' + correct_prefix + subpath + '")'
        def repl_from(m):
            subpath = m.group(1)
            return 'from "' + correct_prefix + subpath + '"'

        new_content = re.sub(
            r'require\("((?:\.\.\/)*assets/[^"]+)"\)',
            repl_require,
            content
        )
        new_content = re.sub(
            r'from "((?:\.\.\/)*assets/[^"]+)"',
            repl_from,
            new_content
        )

        if new_content != original:
            with open(filepath, 'w') as fh:
                fh.write(new_content)
            fixed += 1
        else:
            already_ok += 1

print(f'Fixed: {fixed} files')
print(f'Already OK: {already_ok} files')
"