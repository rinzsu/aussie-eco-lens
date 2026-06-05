"""
ecolens-tag-species — S3-triggered species tagging (assignment §4.2).

On upload under uploads/:
  invoke ecolens-ml (MegaDetector animals + SpeciesNet model.pt)
  save tags + URLs to Firestore, publish SNS alerts
"""

import base64
import json
import os
import re
import time
import urllib.parse
import urllib.request

import boto3
import rsa
from pyasn1.codec.ber import decoder as asn1_decoder

from species_names import normalize_ml_tags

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


def parse_upload_key(key):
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


def infer_tags_ml(bucket, key):
    """Full animal-only pipeline in ecolens-ml (mdv5a + model.pt)."""
    payload = {'action': 'tag', 'bucket': bucket, 'key': key}
    resp = lambda_client.invoke(
        FunctionName=ML_LAMBDA_NAME,
        InvocationType='RequestResponse',
        Payload=json.dumps(payload).encode(),
    )
    raw = resp['Payload'].read().decode('utf-8') or '{}'
    body = json.loads(raw)
    if resp.get('FunctionError'):
        raise RuntimeError('ecolens-ml error: ' + raw[:500])

    tags = body.get('tags')
    if not isinstance(tags, dict):
        raise RuntimeError('ecolens-ml response missing tags dict')

    return {str(k): int(v) for k, v in tags.items() if int(v) > 0}, body.get('fileType', 'image')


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
            print('sns alert:', species)
        except Exception as err:
            print('sns publish failed:', species, err)


def public_s3_url(bucket, key):
    return f'https://{bucket}.s3.{REGION}.amazonaws.com/{key}'


def process_object(bucket, key):
    if key.startswith(THUMB_PREFIX):
        return {'skipped': True, 'reason': 'thumbnail prefix'}

    parsed = parse_upload_key(key)
    if not parsed:
        return {'skipped': True, 'reason': 'invalid key'}

    checksum, filename = parsed

    if is_video_key(key):
        file_type = 'video'
    elif is_image_key(key):
        file_type = 'image'
    else:
        return {'skipped': True, 'reason': 'unsupported type'}

    raw_tags, ml_file_type = infer_tags_ml(bucket, key)
    tags = normalize_ml_tags(raw_tags)
    file_type = ml_file_type or file_type

    file_url = public_s3_url(bucket, key)
    thumbnail_url = public_s3_url(bucket, THUMB_PREFIX + checksum + '/' + filename)

    project_id = os.environ['GCP_PROJECT_ID']
    token = get_access_token()
    firestore_patch_tags(project_id, checksum, tags, token, file_type, file_url, thumbnail_url)
    print('tags saved:', checksum, tags)

    if tags:
        publish_sns_alerts(tags)

    return {'checksum': checksum, 'sourceKey': key, 'fileType': file_type, 'tags': tags}


def parse_event(event):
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
            print('error processing', key, err)
            results.append({'key': key, 'error': str(err)})
    return {'processed': len(results), 'results': results}
