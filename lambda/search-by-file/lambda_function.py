"""
P3-05 — POST /files/search/by-file

1. Accept multipart query file (image/video)
2. Run ML inference (Cloud Run URL from ML_INFER_URL) — query file NOT stored in Firestore
3. Temp file on S3 (query-temp/) deleted after inference
4. Search Firestore for DB files whose tags match detected species (AND logic)
5. Return { results: [{ fileUrl, thumbnailUrl, filename, tags }] } or empty array
"""

import base64
import json
import os
import re
import time
import uuid
import urllib.parse
import urllib.request
from email import policy
from email.parser import BytesParser

import boto3
import rsa
from pyasn1.codec.ber import decoder as asn1_decoder

s3 = boto3.client('s3', region_name='ap-southeast-2')
BUCKET = os.environ.get('S3_BUCKET', 'ecolens-upload')
ALLOWED_TYPES = {
    'image/jpeg', 'image/png', 'image/gif', 'image/webp',
    'video/mp4', 'video/quicktime', 'video/x-msvideo',
}
TEMP_PREFIX = 'query-temp/'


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


def get_header(event, name):
    headers = event.get('headers') or {}
    for key, val in headers.items():
        if key.lower() == name.lower():
            return val
    multi = event.get('multiValueHeaders') or {}
    for key, vals in multi.items():
        if key.lower() == name.lower():
            return vals[0] if vals else None
    return None


def parse_multipart_file(event):
    content_type = get_header(event, 'content-type') or ''
    if 'multipart/form-data' not in content_type.lower():
        raise ValueError('Content-Type must be multipart/form-data')

    body = event.get('body') or ''
    if event.get('isBase64Encoded'):
        raw = base64.b64decode(body)
    elif isinstance(body, str):
        raw = body.encode('utf-8', errors='surrogateescape')
    else:
        raw = body

    msg = BytesParser(policy=policy.default).parsebytes(
        b'Content-Type: ' + content_type.encode() + b'\r\n\r\n' + raw
    )
    for part in msg.iter_parts():
        if part.get_content_disposition() != 'form-data':
            continue
        name = part.get_param('name', header='content-disposition')
        if name not in ('file', 'query', 'queryFile'):
            continue
        filename = part.get_filename() or 'upload.bin'
        data = part.get_payload(decode=True)
        if not data:
            continue
        mime = part.get_content_type() or 'application/octet-stream'
        return filename, mime, data
    raise ValueError('No file field in multipart body (expected name=file)')


def infer_tags_ml(ml_url, filename, content_type, file_bytes):
    boundary = '----EcoLens' + uuid.uuid4().hex
    disposition = (
        f'--{boundary}\r\n'
        f'Content-Disposition: form-data; name="file"; filename="{filename}"\r\n'
        f'Content-Type: {content_type}\r\n\r\n'
    ).encode()
    closing = f'\r\n--{boundary}--\r\n'.encode()
    body = disposition + file_bytes + closing

    req = urllib.request.Request(
        ml_url,
        data=body,
        headers={'Content-Type': f'multipart/form-data; boundary={boundary}'},
        method='POST',
    )
    with urllib.request.urlopen(req, timeout=120) as r:
        payload = json.loads(r.read().decode())

    if 'tags' in payload and isinstance(payload['tags'], dict):
        return {k: int(v) for k, v in payload['tags'].items()}
    if 'species' in payload:
        count = int(payload.get('count', 1))
        return {str(payload['species']): max(1, count)}
    raise ValueError('ML response must include tags map or species field')


def firestore_list_files(project_id, token):
    url = (
        'https://firestore.googleapis.com/v1/projects/'
        + project_id
        + '/databases/ecolens/documents:runQuery'
    )
    query = {'structuredQuery': {'from': [{'collectionId': 'files'}]}}
    req = urllib.request.Request(
        url,
        data=json.dumps(query).encode(),
        headers={
            'Authorization': 'Bearer ' + token,
            'Content-Type': 'application/json',
        },
    )
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read())


def parse_firestore_tags(fields):
    tags_field = fields.get('tags', {})
    if 'mapValue' in tags_field:
        out = {}
        for k, v in tags_field['mapValue'].get('fields', {}).items():
            if 'integerValue' in v:
                out[k] = int(v['integerValue'])
            elif 'doubleValue' in v:
                out[k] = int(float(v['doubleValue']))
            elif 'stringValue' in v:
                out[k] = 1
        return out
    if 'arrayValue' in tags_field:
        values = tags_field['arrayValue'].get('values', [])
        out = {}
        for v in values:
            if 'stringValue' in v:
                out[v['stringValue']] = out.get(v['stringValue'], 0) + 1
        return out
    return {}


def document_to_result(doc):
    fields = doc.get('fields', {})
    file_url = fields.get('fileUrl', {}).get('stringValue', '')
    thumb = fields.get('thumbnailUrl', {}).get('stringValue')
    filename = fields.get('filename', {}).get('stringValue', '')
    tags = parse_firestore_tags(fields)
    return {
        'fileUrl': file_url,
        'thumbnailUrl': thumb,
        'filename': filename,
        'tags': tags,
        'name': filename,
    }


def matches_tag_query(doc_tags, required):
    """AND: each required species must appear with count >= required count."""
    if not required:
        return False
    for species, min_count in required.items():
        if doc_tags.get(species, 0) < min_count:
            return False
    return True


def lambda_handler(event, context):
    if event.get('httpMethod') == 'OPTIONS':
        return cors_response(200, {})

    temp_key = None
    try:
        filename, content_type, file_bytes = parse_multipart_file(event)
    except ValueError as e:
        return cors_response(400, {'error': str(e)})

    if content_type not in ALLOWED_TYPES:
        return cors_response(400, {'error': 'Unsupported file type: ' + content_type})

    ml_url = (os.environ.get('ML_INFER_URL') or '').strip()
    if not ml_url:
        return cors_response(503, {
            'error': 'ML inference not configured. Set ML_INFER_URL to your GCP Cloud Run infer endpoint.',
        })

    temp_key = TEMP_PREFIX + uuid.uuid4().hex + '/' + re.sub(r'[^\w.\-]', '_', filename)

    try:
        s3.put_object(Bucket=BUCKET, Key=temp_key, Body=file_bytes, ContentType=content_type)
        required_tags = infer_tags_ml(ml_url, filename, content_type, file_bytes)
    except urllib.error.HTTPError as e:
        body = e.read().decode(errors='replace')[:500]
        return cors_response(502, {'error': 'ML inference failed', 'detail': body})
    except Exception as e:
        return cors_response(502, {'error': 'ML inference failed: ' + str(e)})
    finally:
        if temp_key:
            try:
                s3.delete_object(Bucket=BUCKET, Key=temp_key)
            except Exception:
                pass

    project_id = os.environ['GCP_PROJECT_ID']
    token = get_access_token()
    raw = firestore_list_files(project_id, token)

    results = []
    for row in raw:
        doc = row.get('document')
        if not doc:
            continue
        parsed = document_to_result(doc)
        if not parsed['fileUrl']:
            continue
        if matches_tag_query(parsed.get('tags') or {}, required_tags):
            results.append(parsed)

    return cors_response(200, {
        'detectedTags': required_tags,
        'results': results,
    })


def cors_response(status_code, body):
    return {
        'statusCode': status_code,
        'headers': {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Headers': 'Content-Type,Authorization',
            'Access-Control-Allow-Methods': 'POST,OPTIONS',
            'Content-Type': 'application/json',
        },
        'body': json.dumps(body),
    }
