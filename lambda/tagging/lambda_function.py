"""
ecolens-tag-species — S3-triggered ML tagging Lambda (P2-02).

Triggered on new objects under uploads/.
- Images: run Rekognition detect_labels directly from S3.
- Videos: download, extract 1 frame/sec with OpenCV, run Rekognition on each frame.
Detected tags are saved to Firestore files/{checksum}.tags (mapValue).

Environment variables:
  S3_BUCKET              — e.g. ecolens-upload
  GCP_PROJECT_ID         — GCP project ID
  FIRESTORE_CREDENTIALS  — service account JSON
  REKOGNITION_MODEL_ARN  — optional; if set, uses Rekognition Custom Labels model
  SNS_TOPIC_ARN          — optional; if set, publishes species alerts to this SNS topic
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
rekognition = boto3.client('rekognition', region_name=REGION)
sns = boto3.client('sns', region_name=REGION)
BUCKET = os.environ.get('S3_BUCKET', 'ecolens-upload')


# ── Firestore auth (same JWT approach as upload + thumbnail Lambdas) ──────────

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


# ── Key helpers (same pattern as thumbnail Lambda) ────────────────────────────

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


# ── Rekognition helpers ───────────────────────────────────────────────────────

def _rekognition_kwargs_s3(bucket, key):
    kwargs = {
        'Image': {'S3Object': {'Bucket': bucket, 'Name': key}},
        'MaxLabels': 20,
        'MinConfidence': 70,
    }
    model_arn = os.environ.get('REKOGNITION_MODEL_ARN', '').strip()
    if model_arn:
        kwargs['ProjectVersionArn'] = model_arn
    return model_arn, kwargs


def _rekognition_kwargs_bytes(image_bytes):
    kwargs = {
        'Image': {'Bytes': image_bytes},
        'MaxLabels': 20,
        'MinConfidence': 70,
    }
    model_arn = os.environ.get('REKOGNITION_MODEL_ARN', '').strip()
    if model_arn:
        kwargs['ProjectVersionArn'] = model_arn
    return model_arn, kwargs


def _labels_to_tags(labels, is_custom):
    tags = {}
    if is_custom:
        for label in labels:
            name = label['Name'].lower()
            tags[name] = tags.get(name, 0) + 1
    else:
        for label in labels:
            name = label['Name'].lower()
            count = max(len(label.get('Instances', [])), 1)
            tags[name] = tags.get(name, 0) + count
    return tags


def detect_labels_s3(bucket, key):
    model_arn, kwargs = _rekognition_kwargs_s3(bucket, key)
    if model_arn:
        resp = rekognition.detect_custom_labels(**kwargs)
        return _labels_to_tags(resp.get('CustomLabels', []), is_custom=True)
    resp = rekognition.detect_labels(**kwargs)
    return _labels_to_tags(resp.get('Labels', []), is_custom=False)


def detect_labels_bytes(image_bytes):
    model_arn, kwargs = _rekognition_kwargs_bytes(image_bytes)
    if model_arn:
        resp = rekognition.detect_custom_labels(**kwargs)
        return _labels_to_tags(resp.get('CustomLabels', []), is_custom=True)
    resp = rekognition.detect_labels(**kwargs)
    return _labels_to_tags(resp.get('Labels', []), is_custom=False)


# ── Video processing (1 frame/sec via OpenCV) ─────────────────────────────────

def extract_and_tag_video(bucket, key):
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
                    frame_tags = detect_labels_bytes(encoded.tobytes())
                    for name, count in frame_tags.items():
                        aggregated[name] = aggregated.get(name, 0) + count
                    frames_processed += 1
            frame_idx += 1

        cap.release()
        print(f'video: processed {frames_processed} frames (1/sec) from {key}')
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
            print('sns alert published for species:', species, '->', topic_arn)
        except Exception as err:
            print('sns publish failed for', species, str(err))


def public_s3_url(bucket, key):
    return f'https://{bucket}.s3.{REGION}.amazonaws.com/{key}'


# ── Main processing ───────────────────────────────────────────────────────────

def process_object(bucket, key):
    if key.startswith(THUMB_PREFIX):
        print('skip: thumbnail object', key)
        return {'skipped': True, 'reason': 'thumbnail prefix'}

    parsed = parse_upload_key(key)
    if not parsed:
        print('skip: not an uploads/ key', key)
        return {'skipped': True, 'reason': 'invalid key'}

    checksum, filename = parsed

    if is_video_key(key):
        file_type = 'video'
        tags = extract_and_tag_video(bucket, key)
    elif is_image_key(key):
        file_type = 'image'
        tags = detect_labels_s3(bucket, key)
    else:
        print('skip: unsupported file type', key)
        return {'skipped': True, 'reason': 'unsupported type'}

    file_url = public_s3_url(bucket, key)
    thumbnail_url = public_s3_url(bucket, THUMB_PREFIX + checksum + '/' + filename)

    project_id = os.environ['GCP_PROJECT_ID']
    token = get_access_token()
    firestore_patch_tags(project_id, checksum, tags, token, file_type, file_url, thumbnail_url)
    print('tags saved to firestore:', checksum, tags)

    publish_sns_alerts(tags)

    return {'checksum': checksum, 'sourceKey': key, 'fileType': file_type, 'tags': tags}


def parse_event(event):
    """Return list of (bucket, key) from either S3 direct or EventBridge event format."""
    # Direct S3 trigger format
    if 'Records' in event:
        return [
            (r['s3']['bucket']['name'],
             urllib.parse.unquote_plus(r['s3']['object']['key']))
            for r in event['Records']
        ]
    # EventBridge format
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
            print('error processing', key, str(err))
            results.append({'key': key, 'error': str(err)})
    return {'processed': len(results), 'results': results}
