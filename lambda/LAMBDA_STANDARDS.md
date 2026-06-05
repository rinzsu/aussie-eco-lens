# Lambda standards (team)

Apply to **ecolens-thumbnail**, **ecolens-search-by-file**, and Firestore-touching Lambdas.

**ecolens-ml** is a **container only** (Python **3.12** for megadetector). Zip Lambdas stay **Python 3.14**.

| Setting | Value |
|---------|--------|
| Runtime | **Python 3.14** (zip Lambdas) or **Python 3.12** container (`ecolens-ml` only) |
| Architecture | **x86_64** |
| Cryptography layer (zip only) | `arn:aws:lambda:ap-southeast-2:770693421928:layer:Klayers-p314-cryptography:1` |
| Cryptography (container) | `pip install cryptography` in the image (`ecolens-ml` — layers are not supported on Image package type) |
| Timeout (API / Firestore only) | **30 s** — `ecolens-search-by-file` |
| Timeout (thumbnail) | **60 s** — `ecolens-thumbnail` |
| Timeout (ML tagging) | **180 s** — `ecolens-ml`, `ecolens-tag-species` |
| Memory (`ecolens-ml`) | **3008 MB** max (account quota) |

## Firestore auth

Do **not** bundle `rsa` or `pyasn1` (causes 502). Use `lambda/common/firestore_auth.py`:

```python
from firestore_auth import get_access_token
```

JWT signing uses `cryptography.hazmat.primitives` (provided by the Klayers layer above).

## Console checklist (after each deploy)

1. **Runtime** → Python 3.14 zip Lambdas; **ecolens-ml** container from `lambda/ml/Dockerfile` (Python 3.12).
2. **Layers** → add Klayers cryptography layer ARN (all three functions that touch Firestore).
3. **General configuration** → set timeout per table above.
