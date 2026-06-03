"""
ecolens-list-files — List all files with their tags (P4-01).

GET /files
Returns all documents from the Firestore files collection.
"""

import base64
import json
import os
import time
import urllib.parse
import urllib.request

import rsa
from pyasn1.codec.ber import decoder as asn1_decoder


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


def _list_documents(project_id, token, page_size=200):
    url = (
        'https://firestore.googleapis.com/v1/projects/'
        + project_id
        + '/databases/ecolens/documents/files?pageSize='
        + str(page_size)
    )
    req = urllib.request.Request(
        url,
        headers={'Authorization': 'Bearer ' + token},
    )
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read())


def _parse_doc(doc):
    name = doc.get('name', '')
    checksum = name.split('/')[-1]
    fields = doc.get('fields', {})

    filename = fields.get('filename', {}).get('stringValue', checksum)
    file_url = fields.get('fileUrl', {}).get('stringValue', '')
    thumbnail_url = fields.get('thumbnailUrl', {}).get('stringValue', '')
    content_type = fields.get('contentType', {}).get('stringValue', '')
    uploaded_at = fields.get('uploadedAt', {}).get('stringValue', '')

    tag_map = fields.get('tags', {}).get('mapValue', {}).get('fields', {})
    tags = {k: int(v.get('integerValue', 1)) for k, v in tag_map.items()}

    return {
        'checksum': checksum,
        'filename': filename,
        'fileUrl': file_url,
        'thumbnailUrl': thumbnail_url,
        'contentType': content_type,
        'uploadedAt': uploaded_at,
        'tags': tags,
    }


def lambda_handler(event, context):
    if event.get('httpMethod') == 'OPTIONS':
        return resp(200, {})

    project_id = os.environ['GCP_PROJECT_ID']

    try:
        token = _get_access_token()
    except Exception as err:
        return resp(500, {'error': f'GCP auth failed: {err}'})

    try:
        data = _list_documents(project_id, token)
    except Exception as err:
        return resp(500, {'error': f'Firestore list failed: {err}'})

    docs = data.get('documents', [])
    files = []
    for doc in docs:
        try:
            files.append(_parse_doc(doc))
        except Exception:
            pass

    return resp(200, {'files': files})


def resp(status_code, body):
    return {
        'statusCode': status_code,
        'headers': {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Headers': 'Content-Type,Authorization',
            'Access-Control-Allow-Methods': 'GET,OPTIONS',
        },
        'body': json.dumps(body),
    }
