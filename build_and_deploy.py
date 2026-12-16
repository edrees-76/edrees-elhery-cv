import os
import zipfile
import json
import urllib.request

base_dir = r'D:\edrees-elhery-cv'
zip_path = r'D:\edrees-elhery-cv.zip'

print("--- Checking Local Files ---")
for root, dirs, files in os.walk(base_dir):
    for f in files:
        full = os.path.join(root, f)
        rel = os.path.relpath(full, base_dir).replace('\\', '/')
        print(f"  {rel} ({os.path.getsize(full)} bytes)")

print("\n--- Creating Clean Zip with Linux Forward Slashes ---")
if os.path.exists(zip_path):
    os.remove(zip_path)

with zipfile.ZipFile(zip_path, 'w', compression=zipfile.ZIP_DEFLATED) as zf:
    for root, dirs, files in os.walk(base_dir):
        dirs[:] = [d for d in dirs if d not in ('.git', '__pycache__')]
        for f in files:
            if f.endswith('.py') or f.endswith('.zip') or f == '.gitignore':
                continue
            full = os.path.join(root, f)
            rel = os.path.relpath(full, base_dir).replace('\\', '/')
            # force utf-8 flag on zip entry
            zinfo = zipfile.ZipInfo(rel)
            zinfo.compress_type = zipfile.ZIP_DEFLATED
            zinfo.flag_bits |= 0x800  # UTF-8 flag
            with open(full, 'rb') as fp:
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
