"""
P2-03 / P2-02 — Load ML model from S3 via LAMBDA_MODEL_PATH.

Used by species tagging Lambda (S3 trigger on uploads/). Swap models by
changing LAMBDA_MODEL_PATH in Lambda configuration — no code deploy required.

Test event (manual):
{
  "testLoad": true,
  "imageS3Key": "uploads/<checksum>/photo.jpg",
  "videoS3Key": "uploads/<checksum>/clip.mp4"
}
"""

import base64
import json
import os
import tempfile
import time
import urllib.parse
import urllib.request

import boto3
import rsa
from pyasn1.codec.ber import decoder as asn1_decoder

from infer import classify_image_file, classify_pil_image, extract_video_frame
from model_loader import load_species_model, resolve_local_model_path

s3 = boto3.client('s3', region_name='ap-southeast-2')
BUCKET = os.environ.get('S3_BUCKET', 'ecolens-upload')
REGION = 'ap-southeast-2'
UPLOAD_PREFIX = 'uploads/'


def _create_jwt(sa_info):
    now = int(time.time())
    header = base64.urlsafe_b64encode(
        json.dumps({'alg': 'RS256', 'typ': 'JWT'}).encode()
    ).rstrip(b'=').decode()
    payload = base64.urlsafe_b64encode(
        json.dumps({
            'iss': sa_info['client_email'],
            'scope': 'https://www.googleapis.com/auth/datastore',
            'aud': 'https://oauth2.googleapis.com/token',
            'iat': now,
            'exp': now + 3600,
        }).encode()
    ).rstrip(b'=').decode()
    message = f'{header}.{payload}'.encode()
    pem_lines = sa_info['private_key'].strip().split('\n')
    der_bytes = base64.b64decode(''.join(l for l in pem_lines if '---' not in l))
    pkcs8, _ = asn1_decoder.decode(der_bytes)
    rsa_der = bytes(pkcs8[2])
    pkcs1_pem = (
        b'-----BEGIN RSA PRIVATE KEY-----\n'
        + base64.b64encode(rsa_der)
        + b'\n-----END RSA PRIVATE KEY-----'
    )
    private_key = rsa.PrivateKey.load_pkcs1(pkcs1_pem)
    signature = base64.urlsafe_b64encode(
        rsa.sign(message, private_key, 'SHA-256')
    ).rstrip(b'=').decode()
    return f'{header}.{payload}.{signature}'


def _get_access_token():
    sa_info = json.loads(os.environ['FIRESTORE_CREDENTIALS'])
    jwt = _create_jwt(sa_info)
    data = urllib.parse.urlencode({
        'grant_type': 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        'assertion': jwt,
    }).encode()
    req = urllib.request.Request(
        'https://oauth2.googleapis.com/token',
        data=data,
        headers={'Content-Type': 'application/x-www-form-urlencoded'},
    )
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read())['access_token']


def _firestore_configured():
    project_id = os.environ.get('GCP_PROJECT_ID', '').strip()
    creds = os.environ.get('FIRESTORE_CREDENTIALS', '').strip()
    if not project_id or project_id == 'your-gcp-project-id':
        return False
    if not creds or creds == '{}':
        return False
    return True


def _parse_upload_key(key):
    """uploads/{checksum}/{filename} -> checksum or None."""
    if not key.startswith(UPLOAD_PREFIX):
        return None
    rest = key[len(UPLOAD_PREFIX):]
    parts = rest.split('/', 1)
    if len(parts) != 2 or not parts[0] or not parts[1]:
        return None
    return parts[0]


def _firestore_patch_tags(project_id, checksum, species, confidence, token):
    # Keep tag representation compatible with existing query logic: map of species -> count
    # and set status=tagged after ML inference.
    url = (
        'https://firestore.googleapis.com/v1/projects/'
        + project_id
        + '/databases/ecolens/documents/files/'
        + checksum
        + '?updateMask.fieldPaths=tags'
        + '&updateMask.fieldPaths=status'
        + '&updateMask.fieldPaths=predictedSpecies'
        + '&updateMask.fieldPaths=predictionConfidence'
    )
    body = {
        'fields': {
            'tags': {
                'mapValue': {
                    'fields': {
                        species: {'integerValue': '1'},
                    }
                }
            },
            'status': {'stringValue': 'tagged'},
            'predictedSpecies': {'stringValue': species},
            'predictionConfidence': {'doubleValue': float(confidence)},
        }
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode(),
        method='PATCH',
        headers={
            'Authorization': 'Bearer ' + token,
            'Content-Type': 'application/json',
        },
    )
    with urllib.request.urlopen(req):
        pass


def _download_media(key):
    suffix = os.path.splitext(key)[1] or '.bin'
    fd, path = tempfile.mkstemp(suffix=suffix)
    os.close(fd)
    s3.download_file(BUCKET, key, path)
    return path


def _extract_s3_keys(event):
    """Support both direct S3 trigger and EventBridge S3 events."""
    keys = []
    records = event.get('Records') or []
    for record in records:
        obj = (((record or {}).get('s3') or {}).get('object') or {})
        key = obj.get('key')
        if key:
            keys.append(urllib.parse.unquote_plus(key))

    # EventBridge format:
    # {
    #   "source": "aws.s3",
    #   "detail-type": "Object Created",
    #   "detail": {"bucket":{"name":"..."}, "object":{"key":"uploads/..."}}
    # }
    detail = event.get('detail') or {}
    eb_key = ((detail.get('object') or {}).get('key'))
    if eb_key:
        keys.append(urllib.parse.unquote_plus(eb_key))
    return keys


def lambda_handler(event, context):
    model_path = resolve_local_model_path()
    model, device = load_species_model()

    result = {
        'modelPath': model_path,
        'lambdaModelPath': os.environ.get('LAMBDA_MODEL_PATH'),
        'device': device,
        'loaded': True,
    }

    if not event.get('testLoad'):
        # S3-trigger path for real tagging pipeline (P2-02).
        processed = []
        token = None
        project_id = os.environ.get('GCP_PROJECT_ID', '').strip()
        if _firestore_configured():
            token = _get_access_token()
        for key in _extract_s3_keys(event):
            checksum = _parse_upload_key(key)
            if not checksum:
                processed.append({'s3Key': key, 'skipped': True, 'reason': 'invalid key'})
                continue
            local = _download_media(key)
            try:
                # Image path directly; video path uses first frame.
                lower = key.lower()
                if lower.endswith(('.mp4', '.mov', '.avi', '.webm', '.mkv', '.qt')):
                    frame = extract_video_frame(local, frame_index=0)
                    pred = classify_pil_image(frame, model, device)
                else:
                    pred = classify_image_file(local, model, device)
                item = {
                    's3Key': key,
                    'checksum': checksum,
                    **pred,
                }
                if token and project_id:
                    _firestore_patch_tags(
                        project_id=project_id,
                        checksum=checksum,
                        species=pred['species'],
                        confidence=pred['confidence'],
                        token=token,
                    )
                    item['firestoreUpdated'] = True
                else:
                    item['firestoreUpdated'] = False
                    item['firestoreReason'] = 'placeholder or missing Firestore env'
                processed.append(item)
            finally:
                os.remove(local)
        result['processed'] = processed
        return result

    tests = {}

    image_key = event.get('imageS3Key')
    if image_key:
        local = _download_media(image_key)
        try:
            tests['image'] = classify_image_file(local, model, device)
            tests['image']['s3Key'] = image_key
        finally:
            os.remove(local)

    video_key = event.get('videoS3Key')
    if video_key:
        local = _download_media(video_key)
        try:
            frame = extract_video_frame(local, frame_index=0)
            pred = classify_pil_image(frame, model, device)
            tests['video'] = {**pred, 's3Key': video_key, 'frame': 0}
        finally:
            os.remove(local)

    result['tests'] = tests
    return result
