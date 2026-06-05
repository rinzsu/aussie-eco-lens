"""
ecolens-bulk-tags — Bulk tag add/remove Lambda (P4-01).

POST /files/tags
Body: { urls: [...], tags: [...], operation: 1|0 }
  operation 1 = add listed tags to all files in urls
  operation 0 = remove listed tags from all files in urls (silently ignored if not present)

Returns 200 if all succeed, 207 if partial failures, 400 for bad input.
"""

import base64
import json
import os
import re
import time
import urllib.parse
import urllib.request

import rsa
from pyasn1.codec.ber import decoder as asn1_decoder

REGION = 'ap-southeast-2'

S3_URL_RE = re.compile(
    r'https://[^/]+\.s3(?:[.-][^/]+)?\.amazonaws\.com/uploads/([^/?#]+)/'
)


# ── Firestore JWT auth (same pattern as tagging Lambda) ───────────────────────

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


# ── Firestore helpers ─────────────────────────────────────────────────────────

def _firestore_url(project_id, checksum):
    return (
        'https://firestore.googleapis.com/v1/projects/'
        + project_id
        + '/databases/ecolens/documents/files/'
        + checksum
    )


def _get_tags(project_id, checksum, token):
    req = urllib.request.Request(
        _firestore_url(project_id, checksum) + '?mask.fieldPaths=tags',
        headers={'Authorization': 'Bearer ' + token},
    )
    with urllib.request.urlopen(req) as r:
        doc = json.loads(r.read())
    fields = doc.get('fields', {})
    tag_map = fields.get('tags', {}).get('mapValue', {}).get('fields', {})
    return {k: int(v.get('integerValue', 1)) for k, v in tag_map.items()}


def _patch_tags(project_id, checksum, tags, token):
    tag_fields = {k: {'integerValue': str(v)} for k, v in tags.items()}
    body = {'fields': {'tags': {'mapValue': {'fields': tag_fields}}}}
    url = _firestore_url(project_id, checksum) + '?updateMask.fieldPaths=tags'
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


# ── Core logic ────────────────────────────────────────────────────────────────

def extract_checksum(url):
    m = S3_URL_RE.search(url)
    return m.group(1) if m else None


def process_url(project_id, url, tags_to_apply, operation, token):
    checksum = extract_checksum(url)
    if not checksum:
        raise ValueError(f'Cannot parse checksum from URL: {url}')

    current = _get_tags(project_id, checksum, token)

    if operation == 1:
        for tag in tags_to_apply:
            if tag not in current:
                current[tag] = 1
    else:
        for tag in tags_to_apply:
            current.pop(tag, None)

    _patch_tags(project_id, checksum, current, token)
    return {'url': url, 'checksum': checksum, 'tags': current}


# ── Handler ───────────────────────────────────────────────────────────────────

def lambda_handler(event, context):
    try:
        body = json.loads(event.get('body') or '{}')
    except (json.JSONDecodeError, TypeError):
        return resp(400, {'error': 'Invalid JSON body'})

    urls = body.get('urls', [])
    tags = body.get('tags', [])
    operation = body.get('operation')

    if not isinstance(urls, list) or not urls:
        return resp(400, {'error': 'urls must be a non-empty array'})
    if not isinstance(tags, list) or not tags:
        return resp(400, {'error': 'tags must be a non-empty array'})
    if operation not in (0, 1):
        return resp(400, {'error': 'operation must be 0 (remove) or 1 (add)'})

    # Normalise tag names to lowercase so they always match stored tags
    tags = [t.strip().lower() for t in tags if t.strip()]
    if not tags:
        return resp(400, {'error': 'tags must be a non-empty array'})

    project_id = os.environ['GCP_PROJECT_ID']
    try:
        token = _get_access_token()
    except Exception as err:
        return resp(500, {'error': f'Failed to authenticate with GCP: {err}'})

    results = []
    errors = []
    for url in urls:
        try:
            result = process_url(project_id, url, tags, operation, token)
            results.append(result)
            print('updated:', result['checksum'], 'op:', operation, 'tags:', tags)
        except Exception as err:
            print('failed for url', url, str(err))
            errors.append({'url': url, 'error': str(err)})

    if errors and results:
        return resp(207, {'updated': results, 'errors': errors})
    if errors:
        return resp(500, {'error': 'All updates failed', 'errors': errors})
    return resp(200, {'updated': results})


def resp(status_code, body):
    return {
        'statusCode': status_code,
        'headers': {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
        },
        'body': json.dumps(body),
    }
