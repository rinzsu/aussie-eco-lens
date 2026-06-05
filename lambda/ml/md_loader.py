"""
Resolve MegaDetector weights (mdv5a.pt) from LAMBDA_MD_MODEL_PATH.

Same S3 / env pattern as model_loader.py (assignment §4.1).
"""

import os
import urllib.parse

import boto3

REGION = 'ap-southeast-2'
s3 = boto3.client('s3', region_name=REGION)

_CACHED_MD_PATH = None


def _parse_s3_uri(uri):
    parsed = urllib.parse.urlparse(uri)
    if not parsed.netloc or not parsed.path:
        raise ValueError('Invalid S3 URI: ' + uri)
    return parsed.netloc, parsed.path.lstrip('/')


def resolve_local_md_path():
    """Download mdv5a.pt to /tmp once per cold start."""
    global _CACHED_MD_PATH
    if _CACHED_MD_PATH and os.path.isfile(_CACHED_MD_PATH):
        return _CACHED_MD_PATH

    raw = (os.environ.get('LAMBDA_MD_MODEL_PATH') or 'models/mdv5a.pt').strip()
    if raw.startswith('s3://'):
        bucket, key = _parse_s3_uri(raw)
        local_path = os.path.join('/tmp', os.path.basename(key) or 'mdv5a.pt')
        s3.download_file(bucket, key, local_path)
    elif os.path.isfile(raw):
        local_path = raw
    else:
        bucket = os.environ.get('S3_BUCKET', 'ecolens-upload')
        key = raw.lstrip('/')
        local_path = os.path.join('/tmp', os.path.basename(key) or 'mdv5a.pt')
        s3.download_file(bucket, key, local_path)

    _CACHED_MD_PATH = local_path
    return local_path
