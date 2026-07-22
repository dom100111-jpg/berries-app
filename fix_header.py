import pathlib

path = pathlib.Path('app/company-stack/berries-services/feed.tsx')
lines = path.read_text().splitlines()

# Keep: 0-4 (new header) + 10 onward (skip 5-9 duplicated)
fixed = lines[0:5] + lines[10:]
path.write_text('\n'.join(fixed) + '\n')
print(f'Fixed {path}: {len(lines)} -> {len(fixed)} lines')