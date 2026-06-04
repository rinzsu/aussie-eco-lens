# Lambda standards (team)

Apply to **ecolens-thumbnail**, **ecolens-search-by-file**, and Firestore-touching Lambdas.

**ecolens-ml** (P2-03 only) loads `model.pt` via `LAMBDA_MODEL_PATH`; it does not need the cryptography layer or Firestore env unless you extend it for P2-02.

| Setting | Value |
|---------|--------|
| Runtime | **Python 3.14** (zip) or container base `public.ecr.aws/lambda/python:3.14` |
| Architecture | **x86_64** |
| Cryptography layer (zip only) | `arn:aws:lambda:ap-southeast-2:770693421928:layer:Klayers-p314-cryptography:1` |
| Cryptography (container) | `pip install cryptography` in the image (`ecolens-ml` — layers are not supported on Image package type) |
| Timeout (API / Firestore only) | **30 s** — `ecolens-search-by-file` |
| Timeout (image / video processing) | **1 min** — `ecolens-thumbnail`, `ecolens-ml` |

## Firestore auth

Do **not** bundle `rsa` or `pyasn1` (causes 502). Use `lambda/common/firestore_auth.py`:

```python
from firestore_auth import get_access_token
```

JWT signing uses `cryptography.hazmat.primitives` (provided by the Klayers layer above).

## Console checklist (after each deploy)

1. **Runtime** → Python 3.14 (or container image rebuilt from `lambda/ml/Dockerfile`).
2. **Layers** → add Klayers cryptography layer ARN (all three functions that touch Firestore).
3. **General configuration** → set timeout per table above.
