"""
ecolens-tag-species — S3-triggered ML tagging Lambda (P2-02).

Triggered on new objects under uploads/ via S3 EventBridge.

Pipeline (uses the provided models, NOT AWS Rekognition):
  Images  → invoke ecolens-ml { s3Key }           → species + confidence → Firestore
  Videos  → download, extract 1 frame/sec (OpenCV)
           → invoke ecolens-ml { imageBase64 } per frame
           → aggregate species counts across frames → Firestore

Environment variables:
  S3_BUCKET                  — e.g. ecolens-upload
  GCP_PROJECT_ID             — GCP project ID
  FIRESTORE_CREDENTIALS      — service account JSON (stringified)
  ML_LAMBDA_NAME             — name of the ecolens-ml Lambda (default: ecolens-ml)
  ML_CONFIDENCE_THRESHOLD    — minimum confidence to accept a prediction (default: 0.3)
"""

import base64
import json
import os
import re
import tempfile
import time
import urllib.parse
import urllib.request

import boto3
import cv2
import rsa
from pyasn1.codec.ber import decoder as asn1_decoder

REGION = 'ap-southeast-2'
UPLOAD_PREFIX = 'uploads/'
THUMB_PREFIX = 'thumbnails/'

IMAGE_EXTENSIONS = {'.jpg', '.jpeg', '.png', '.gif', '.webp'}
VIDEO_EXTENSIONS = {'.mp4', '.mov', '.avi', '.webm', '.mkv', '.qt'}

s3 = boto3.client('s3', region_name=REGION)
lambda_client = boto3.client('lambda', region_name=REGION)
sns = boto3.client('sns', region_name=REGION)

BUCKET = os.environ.get('S3_BUCKET', 'ecolens-upload')
ML_LAMBDA_NAME = os.environ.get('ML_LAMBDA_NAME', 'ecolens-ml')
CONFIDENCE_THRESHOLD = float(os.environ.get('ML_CONFIDENCE_THRESHOLD', '0.3'))


# ── Firestore auth ────────────────────────────────────────────────────────────

def create_jwt(sa_info):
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


def get_access_token():
    sa_info = json.loads(os.environ['FIRESTORE_CREDENTIALS'])
    jwt = create_jwt(sa_info)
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


# ── Firestore write ───────────────────────────────────────────────────────────

def firestore_patch_tags(project_id, checksum, tags, token, file_type, file_url, thumbnail_url):
    url = (
        'https://firestore.googleapis.com/v1/projects/'
        + project_id
        + '/databases/ecolens/documents/files/'
        + checksum
        + '?updateMask.fieldPaths=tags'
        + '&updateMask.fieldPaths=status'
        + '&updateMask.fieldPaths=fileType'
        + '&updateMask.fieldPaths=fileUrl'
        + '&updateMask.fieldPaths=thumbnailUrl'
    )
    tag_fields = {k: {'integerValue': str(v)} for k, v in tags.items()}
    body = {
        'fields': {
            'tags':         {'mapValue': {'fields': tag_fields}},
            'status':       {'stringValue': 'tagged'},
            'fileType':     {'stringValue': file_type},
            'fileUrl':      {'stringValue': file_url},
            'thumbnailUrl': {'stringValue': thumbnail_url},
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


# ── Key helpers ───────────────────────────────────────────────────────────────

def parse_upload_key(key):
    """uploads/{checksum}/{filename} -> (checksum, filename) or None."""
    if not key.startswith(UPLOAD_PREFIX):
        return None
    rest = key[len(UPLOAD_PREFIX):]
    parts = rest.split('/', 1)
    if len(parts) != 2 or not parts[0] or not parts[1]:
        return None
    return parts[0], parts[1]


def is_video_key(key):
    return any(key.lower().endswith(ext) for ext in VIDEO_EXTENSIONS)


def is_image_key(key):
    lower = key.lower()
    if any(lower.endswith(ext) for ext in VIDEO_EXTENSIONS):
        return False
    return any(lower.endswith(ext) for ext in IMAGE_EXTENSIONS)


def public_s3_url(bucket, key):
    return f'https://{bucket}.s3.{REGION}.amazonaws.com/{key}'


# ── ML inference via ecolens-ml Lambda ───────────────────────────────────────

def invoke_ml_s3(s3_key):
    """
    Invoke ecolens-ml with an S3 key to classify an image.
    Returns (species_str, confidence_float) or (None, 0.0) on failure.
    """
    payload = json.dumps({'s3Key': s3_key}).encode()
    response = lambda_client.invoke(
        FunctionName=ML_LAMBDA_NAME,
        InvocationType='RequestResponse',
        Payload=payload,
    )
    result = json.loads(response['Payload'].read())
    if response.get('FunctionError'):
        print(f'ecolens-ml error for {s3_key}: {result}')
        return None, 0.0
    return result.get('species'), float(result.get('confidence', 0))


def invoke_ml_bytes(jpeg_bytes):
    """
    Invoke ecolens-ml with a raw JPEG frame encoded as base64.
    Used for video frames — avoids writing temp objects to S3.
    Returns (species_str, confidence_float) or (None, 0.0) on failure.
    """
    image_b64 = base64.b64encode(jpeg_bytes).decode()
    payload = json.dumps({'imageBase64': image_b64}).encode()
    response = lambda_client.invoke(
        FunctionName=ML_LAMBDA_NAME,
        InvocationType='RequestResponse',
        Payload=payload,
    )
    result = json.loads(response['Payload'].read())
    if response.get('FunctionError'):
        print(f'ecolens-ml error for frame: {result}')
        return None, 0.0
    return result.get('species'), float(result.get('confidence', 0))


# ── Image tagging ─────────────────────────────────────────────────────────────

def tag_image(bucket, key):
    """
    Classify a single image using the provided model via ecolens-ml.
    Returns { 'species_name': 1 } or {} if confidence is below threshold.
    """
    species, confidence = invoke_ml_s3(key)
    if not species or confidence < CONFIDENCE_THRESHOLD:
        print(f'image: skipped (confidence={confidence:.2f}) for {key}')
        return {}
    tag_name = species.lower()
    print(f'image: {tag_name} ({confidence:.2f}) for {key}')
    return {tag_name: 1}


# ── Video tagging (1 frame/sec via OpenCV) ────────────────────────────────────

def tag_video(bucket, key):
    """
    Download video, extract 1 frame/sec, classify each frame via ecolens-ml.
    Aggregates species counts: a species seen in 3 frames → count = 3.
    Returns { 'species_name': count, ... }
    """
    with tempfile.TemporaryDirectory() as tmp:
        local_video = os.path.join(tmp, 'video')
        s3.download_file(bucket, key, local_video)

        cap = cv2.VideoCapture(local_video)
        fps = cap.get(cv2.CAP_PROP_FPS) or 25
        frame_interval = max(int(fps), 1)

        aggregated = {}
        frame_idx = 0
        frames_processed = 0

        while True:
            ret, frame = cap.read()
            if not ret:
                break

            if frame_idx % frame_interval == 0:
                ok, encoded = cv2.imencode('.jpg', frame, [int(cv2.IMWRITE_JPEG_QUALITY), 85])
                if ok:
                    species, confidence = invoke_ml_bytes(encoded.tobytes())
                    if species and confidence >= CONFIDENCE_THRESHOLD:
                        tag_name = species.lower()
                        aggregated[tag_name] = aggregated.get(tag_name, 0) + 1
                        print(f'video frame {frame_idx}: {tag_name} ({confidence:.2f})')
                frames_processed += 1

            frame_idx += 1

        cap.release()
        print(f'video: {frames_processed} frames processed → {aggregated}')
        return aggregated


# ── SNS publish ───────────────────────────────────────────────────────────────

def _species_topic_arn(species):
    safe = re.sub(r'[^a-zA-Z0-9-_]', '-', species.lower().strip())
    safe = re.sub(r'-+', '-', safe).strip('-')
    resp = sns.create_topic(Name=f'ecolens-species-{safe}')
    return resp['TopicArn']


def publish_sns_alerts(tags):
    for species in tags:
        try:
            topic_arn = _species_topic_arn(species)
            sns.publish(
                TopicArn=topic_arn,
                Subject=f'New observation: {species}',
                Message=f'A new file was uploaded containing "{species}". Log in to EcoLens to view it.',
            )
            print(f'SNS alert: {species} → {topic_arn}')
        except Exception as err:
            print(f'SNS publish failed for {species}: {err}')


# ── Main processing ───────────────────────────────────────────────────────────

def process_object(bucket, key):
    if key.startswith(THUMB_PREFIX):
        print(f'skip: thumbnail {key}')
        return {'skipped': True, 'reason': 'thumbnail prefix'}

    parsed = parse_upload_key(key)
    if not parsed:
        print(f'skip: not an uploads/ key {key}')
        return {'skipped': True, 'reason': 'invalid key'}

    checksum, filename = parsed

    if is_video_key(key):
        file_type = 'video'
        tags = tag_video(bucket, key)
    elif is_image_key(key):
        file_type = 'image'
        tags = tag_image(bucket, key)
    else:
        print(f'skip: unsupported type {key}')
        return {'skipped': True, 'reason': 'unsupported type'}

    print(f'final tags for {checksum}: {tags}')

    file_url = public_s3_url(bucket, key)
    thumbnail_url = public_s3_url(bucket, THUMB_PREFIX + checksum + '/' + filename)

    project_id = os.environ['GCP_PROJECT_ID']
    token = get_access_token()
    firestore_patch_tags(project_id, checksum, tags, token, file_type, file_url, thumbnail_url)
    print(f'Firestore updated: {checksum}')

    if tags:
        publish_sns_alerts(tags)

    return {'checksum': checksum, 'sourceKey': key, 'fileType': file_type, 'tags': tags}


def parse_event(event):
    """Return list of (bucket, key) from S3 direct trigger or EventBridge."""
    if 'Records' in event:
        return [
            (r['s3']['bucket']['name'],
             urllib.parse.unquote_plus(r['s3']['object']['key']))
            for r in event['Records']
        ]
    if event.get('source') == 'aws.s3':
        bucket = event['detail']['bucket']['name']
        key = urllib.parse.unquote_plus(event['detail']['object']['key'])
        return [(bucket, key)]
    return []


def lambda_handler(event, context):
    results = []
    for bucket, key in parse_event(event):
        try:
            results.append(process_object(bucket, key))
        except Exception as err:
            print(f'error processing {key}: {err}')
            results.append({'key': key, 'error': str(err)})
    return {'processed': len(results), 'results': results}
