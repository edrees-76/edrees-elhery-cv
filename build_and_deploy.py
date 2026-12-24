import os
import sys
import zipfile
import json
import urllib.request

base_dir = r'D:\edrees-elhery-cv'
zip_path = r'D:\edrees-elhery-cv.zip'

# Only these are published. Anything else in the project folder stays local.
# When the site gets a new asset folder (e.g. css/), add it to SITE_DIRS.
SITE_DIRS = ('assets', 'logo', 'media')
# The pages use only this file of logo/. The original logos stay local (the old CVs in archive/ use them).
LOGO_FILES = ('efh_favicon.png',)
# Inside those folders only these types are published, so a stray data file or document stays local.
SITE_DIR_EXTENSIONS = ('.webp', '.svg', '.jpg', '.jpeg', '.png', '.ico', '.js', '.css', '.mp4', '.woff2')
SITE_ROOT_EXTENSIONS = ('.html', '.jpg', '.jpeg', '.png', '.ico', '.svg', '.webp')


def collect_site_files():
    """Return (relative paths to publish, top-level names left out)."""
    included, skipped = [], []
    for name in sorted(os.listdir(base_dir)):
        full = os.path.join(base_dir, name)
        if os.path.isdir(full) and name in SITE_DIRS:
            for root, dirs, files in os.walk(full):
                for f in files:
                    if name == 'logo' and f not in LOGO_FILES:
                        skipped.append('logo/' + f)
                        continue
                    rel = os.path.relpath(os.path.join(root, f), base_dir)
                    if not f.lower().endswith(SITE_DIR_EXTENSIONS):
                        skipped.append(rel.replace('\\', '/'))
                        continue
                    included.append(rel.replace('\\', '/'))
        elif os.path.isfile(full) and name.lower().endswith(SITE_ROOT_EXTENSIONS):
            included.append(name)
        else:
            skipped.append(name)
    return included, skipped


site_files, skipped = collect_site_files()

print("--- Files To Publish ---")
for rel in site_files:
    print(f"  {ascii(rel)} ({os.path.getsize(os.path.join(base_dir, rel))} bytes)")

print("\n--- Skipped (not published) ---")
for name in skipped:
    print(f"  {ascii(name)}")

if '--dry-run' in sys.argv:
    print("\nDRY RUN: no zip created, nothing uploaded.")
    sys.exit(0)

print("\n--- Creating Clean Zip with Linux Forward Slashes ---")
if os.path.exists(zip_path):
    os.remove(zip_path)

with zipfile.ZipFile(zip_path, 'w', compression=zipfile.ZIP_DEFLATED) as zf:
    for rel in site_files:
        # force utf-8 flag on zip entry
        zinfo = zipfile.ZipInfo(rel)
        zinfo.compress_type = zipfile.ZIP_DEFLATED
        zinfo.flag_bits |= 0x800  # UTF-8 flag
        with open(os.path.join(base_dir, rel), 'rb') as fp:
            zf.writestr(zinfo, fp.read())

print("\n--- Verifying Zip Entries ---")
with zipfile.ZipFile(zip_path, 'r') as zf:
    for info in zf.infolist():
        print(f"  {repr(info.filename)}: {info.file_size} bytes")

print("\n--- Uploading to Netlify ---")
cfg = json.load(open(r'C:\Users\DELL\AppData\Roaming\netlify\Config\config.json'))
token = cfg.get('users', {}).get('691da0be1a677a81fd0ab78d', {}).get('auth', {}).get('token')
site_id = '48de9d23-443a-4552-aaf3-db209cf83a55'

with open(zip_path, 'rb') as f:
    zip_bytes = f.read()

req = urllib.request.Request(
    f'https://api.netlify.com/api/v1/sites/{site_id}/deploys',
    data=zip_bytes,
    headers={
        'Authorization': f'Bearer {token}',
        'Content-Type': 'application/zip',
        'User-Agent': 'NetlifyCLI'
    },
    method='POST'
)

with urllib.request.urlopen(req) as resp:
    res = json.loads(resp.read().decode())
    print(f"DEPLOY SUCCESS: {res.get('id')}, state={res.get('state')}")
