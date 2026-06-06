"""
ecolens-thumbnail — S3-triggered thumbnail generation (P2-01).

Triggered on new objects under uploads/ (images only).
Resizes with OpenCV (max 300px wide, aspect ratio preserved), compresses JPEG,
writes to thumbnails/{checksum}/{filename}, updates Firestore thumbnailUrl.

Environment variables:
  S3_BUCKET              — e.g. ecolens-upload
  GCP_PROJECT_ID         — placeholder: your-gcp-project-id (copy from ecolens-upload)
  FIRESTORE_CREDENTIALS  — placeholder: {} (copy JSON from ecolens-upload)
"""

import base64
import json
import os
import tempfile
import time
import urllib.parse
import urllib.request

import boto3
import cv2
import rsa
from pyasn1.codec.ber import decoder as asn1_decoder

REGION = 'ap-southeast-2'
MAX_WIDTH = 300
JPEG_QUALITY = 85
UPLOAD_PREFIX = 'uploads/'
THUMB_PREFIX = 'thumbnails/'

IMAGE_EXTENSIONS = {'.jpg', '.jpeg', '.png', '.gif', '.webp'}
VIDEO_EXTENSIONS = {'.mp4', '.mov', '.avi', '.webm', '.mkv', '.qt'}

s3 = boto3.client('s3', region_name=REGION)
BUCKET = os.environ.get('S3_BUCKET', 'ecolens-upload')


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


def firestore_configured():
    project_id = os.environ.get('GCP_PROJECT_ID', '').strip()
    creds = os.environ.get('FIRESTORE_CREDENTIALS', '').strip()
    if not project_id or project_id == 'your-gcp-project-id':
        return False
    if not creds or creds == '{}':
        return False
    return True


def firestore_patch_thumbnail(project_id, checksum, thumbnail_url, token):
    url = (
        'https://firestore.googleapis.com/v1/projects/'
        + project_id
        + '/databases/ecolens/documents/files/'
        + checksum
        + '?updateMask.fieldPaths=thumbnailUrl'
    )
    body = {
        'fields': {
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


def parse_upload_key(key):
    """uploads/{checksum}/{filename} -> (checksum, filename) or None."""
    if not key.startswith(UPLOAD_PREFIX):
        return None
    rest = key[len(UPLOAD_PREFIX):]
    parts = rest.split('/', 1)
    if len(parts) != 2 or not parts[0] or not parts[1]:
        return None
    return parts[0], parts[1]


def is_image_key(key):
    lower = key.lower()
    if any(lower.endswith(ext) for ext in VIDEO_EXTENSIONS):
        return False
    return any(lower.endswith(ext) for ext in IMAGE_EXTENSIONS)


def is_video_key(key):
    return any(key.lower().endswith(ext) for ext in VIDEO_EXTENSIONS)


def public_s3_url(bucket, key):
    return f'https://{bucket}.s3.{REGION}.amazonaws.com/{key}'


def resize_and_compress(image_path):
    img = cv2.imread(image_path)
    if img is None:
        raise ValueError('Could not decode image')

    height, width = img.shape[:2]
    if width > MAX_WIDTH:
        new_width = MAX_WIDTH
        new_height = int(height * (MAX_WIDTH / width))
        img = cv2.resize(img, (new_width, new_height), interpolation=cv2.INTER_AREA)

    ok, encoded = cv2.imencode(
        '.jpg',
        img,
        [int(cv2.IMWRITE_JPEG_QUALITY), JPEG_QUALITY],
    )
    if not ok:
        raise ValueError('JPEG encode failed')
    return encoded.tobytes()


def extract_video_thumbnail(video_path):
    """Extract the first readable frame from a video and return JPEG bytes."""
    cap = cv2.VideoCapture(video_path)
    thumb_bytes = None
    for _ in range(30):  # try up to 30 frames in case early frames are blank
        ret, frame = cap.read()
        if not ret:
            break
        if frame is not None and frame.size > 0:
            # Resize to MAX_WIDTH preserving aspect ratio
            height, width = frame.shape[:2]
            if width > MAX_WIDTH:
                new_height = int(height * (MAX_WIDTH / width))
                frame = cv2.resize(frame, (MAX_WIDTH, new_height), interpolation=cv2.INTER_AREA)
            ok, encoded = cv2.imencode('.jpg', frame, [int(cv2.IMWRITE_JPEG_QUALITY), JPEG_QUALITY])
            if ok:
                thumb_bytes = encoded.tobytes()
                break
    cap.release()
    if thumb_bytes is None:
        raise ValueError('Could not extract a frame from video')
    return thumb_bytes


def process_object(bucket, key):
    if key.startswith(THUMB_PREFIX):
        print('skip: thumbnail object', key)
        return {'skipped': True, 'reason': 'thumbnail prefix'}

    parsed = parse_upload_key(key)
    if not parsed:
        print('skip: not an uploads/ key', key)
        return {'skipped': True, 'reason': 'invalid key'}

    is_image = is_image_key(key)
    is_video = is_video_key(key)

    if not is_image and not is_video:
        print('skip: unsupported file type', key)
        return {'skipped': True, 'reason': 'unsupported type'}

    checksum, filename = parsed
    # Thumbnail is always saved as .jpg regardless of original extension
    thumb_filename = filename.rsplit('.', 1)[0] + '.jpg' if is_video else filename
    thumb_key = THUMB_PREFIX + checksum + '/' + thumb_filename

    with tempfile.TemporaryDirectory() as tmp:
        local_in = os.path.join(tmp, 'input')
        local_out = os.path.join(tmp, 'thumb.jpg')
        s3.download_file(bucket, key, local_in)

        if is_video:
            thumb_bytes = extract_video_thumbnail(local_in)
        else:
            thumb_bytes = resize_and_compress(local_in)

        with open(local_out, 'wb') as f:
            f.write(thumb_bytes)
        s3.upload_file(
            local_out,
            bucket,
            thumb_key,
            ExtraArgs={'ContentType': 'image/jpeg'},
        )

    thumb_url = public_s3_url(bucket, thumb_key)
    print('thumbnail written', thumb_key)

    if firestore_configured():
        project_id = os.environ['GCP_PROJECT_ID']
        token = get_access_token()
        firestore_patch_thumbnail(project_id, checksum, thumb_url, token)
        print('firestore updated thumbnailUrl', checksum)
    else:
        print('firestore skipped (placeholder env vars)')

    return {
        'checksum': checksum,
        'sourceKey': key,
        'thumbnailKey': thumb_key,
        'thumbnailUrl': thumb_url,
    }


def lambda_handler(event, context):
    results = []
    for record in event.get('Records', []):
        bucket = record['s3']['bucket']['name']
        key = urllib.parse.unquote_plus(record['s3']['object']['key'])
        try:
            results.append(process_object(bucket, key))
        except Exception as err:
            print('error processing', key, str(err))
            results.append({'key': key, 'error': str(err)})
    return {'processed': len(results), 'results': results}
