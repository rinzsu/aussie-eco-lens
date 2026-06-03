"""
Load SpeciesNet-style model weights from LAMBDA_MODEL_PATH (P2-03).

LAMBDA_MODEL_PATH may be:
  - s3://ecolens-upload/models/model.pt
  - models/model.pt  (uses S3_BUCKET env, default ecolens-upload)

Downloaded once per cold start to /tmp; swap models by changing the env var only.
"""

import os
import urllib.parse

import boto3

REGION = 'ap-southeast-2'
s3 = boto3.client('s3', region_name=REGION)

_CACHED_LOCAL_PATH = None
_CACHED_MODEL = None
_CACHED_DEVICE = None


def resolve_local_model_path():
    """Download (if needed) and return local path to model.pt."""
    global _CACHED_LOCAL_PATH
    if _CACHED_LOCAL_PATH and os.path.isfile(_CACHED_LOCAL_PATH):
        return _CACHED_LOCAL_PATH

    raw = (os.environ.get('LAMBDA_MODEL_PATH') or '').strip()
    if not raw:
        raise ValueError('LAMBDA_MODEL_PATH environment variable is required')

    if raw.startswith('s3://'):
        bucket, key = _parse_s3_uri(raw)
        local_path = os.path.join('/tmp', os.path.basename(key) or 'model.pt')
        s3.download_file(bucket, key, local_path)
    elif os.path.isfile(raw):
        local_path = raw
    else:
        bucket = os.environ.get('S3_BUCKET', 'ecolens-upload')
        key = raw.lstrip('/')
        local_path = os.path.join('/tmp', os.path.basename(key) or 'model.pt')
        s3.download_file(bucket, key, local_path)
    _CACHED_LOCAL_PATH = local_path
    return local_path


def _parse_s3_uri(uri):
    parsed = urllib.parse.urlparse(uri)
    if not parsed.netloc or not parsed.path:
        raise ValueError('Invalid S3 URI: ' + uri)
    return parsed.netloc, parsed.path.lstrip('/')


def load_species_model():
    """Load PyTorch model; cached for warm Lambda invocations."""
    global _CACHED_MODEL, _CACHED_DEVICE
    if _CACHED_MODEL is not None:
        return _CACHED_MODEL, _CACHED_DEVICE

    import torch

    path = resolve_local_model_path()
    if torch.cuda.is_available():
        device = 'cuda'
    else:
        device = 'cpu'

    model = torch.load(path, map_location=device, weights_only=False)
    model.eval()
    model.to(device)
    _CACHED_MODEL = model
    _CACHED_DEVICE = device
    return model, device
