"""
ecolens-query-tags — Search files by tag counts (assignment §4.3).

POST /files/search/tags
Body: { "tags": { "dingo": 1, "common wombat": 2 } }
Logical AND between all requested tags. Returns matching file URLs.
"""

import base64
import json
import os
import time
import urllib.parse
import urllib.request

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding

from species_names import matches_tag_query, normalize_query_tags


def get_access_token():
    sa_info = json.loads(os.environ['FIRESTORE_CREDENTIALS'])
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
    private_key = serialization.load_pem_private_key(
        sa_info['private_key'].encode(), password=None
    )
    signature = base64.urlsafe_b64encode(
        private_key.sign(message, padding.PKCS1v15(), hashes.SHA256())
    ).rstrip(b'=').decode()
    jwt = f'{header}.{payload}.{signature}'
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


def get_all_files(project_id, token):
    url = (
        'https://firestore.googleapis.com/v1/projects/'
        + project_id
        + '/databases/ecolens/documents/files'
    )
    req = urllib.request.Request(
        url, headers={'Authorization': 'Bearer ' + token},
    )
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read()).get('documents', [])


def parse_doc_tags(fields):
    tags_field = fields.get('tags', {})
    if 'mapValue' not in tags_field:
        return {}
    out = {}
    for k, v in tags_field['mapValue'].get('fields', {}).items():
        if 'integerValue' in v:
            out[k] = int(v['integerValue'])
        elif 'doubleValue' in v:
            out[k] = int(float(v['doubleValue']))
        elif 'stringValue' in v:
            out[k] = 1
    return out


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


def lambda_handler(event, context):
    if event.get('httpMethod') == 'OPTIONS':
        return cors_response(200, {})

    try:
        body = json.loads(event.get('body') or '{}')
    except (json.JSONDecodeError, TypeError):
        return cors_response(400, {'error': 'Invalid JSON body'})

    raw_tags = body.get('tags')
    if not isinstance(raw_tags, dict) or not raw_tags:
        return cors_response(400, {'error': 'tags must be a non-empty object'})

    required = normalize_query_tags(raw_tags)
    if not required:
        return cors_response(400, {'error': 'No valid tags after normalization'})

    project_id = os.environ['GCP_PROJECT_ID']
    token = get_access_token()
    documents = get_all_files(project_id, token)

    matched = []
    for doc in documents:
        fields = doc.get('fields', {})
        doc_tags = parse_doc_tags(fields)
        if not matches_tag_query(doc_tags, required):
            continue

        file_url = fields.get('fileUrl', {}).get('stringValue', '')
        thumbnail_url = fields.get('thumbnailUrl', {}).get('stringValue', '')
        content_type = fields.get('contentType', {}).get('stringValue', '')
        filename = fields.get('filename', {}).get('stringValue', '')

        if 'video' in content_type:
            matched.append({'type': 'video', 'fileUrl': file_url, 'name': filename})
        else:
            matched.append({
                'type': 'image',
                'thumbnailUrl': thumbnail_url,
                'fileUrl': file_url,
                'name': filename,
            })

    return cors_response(200, {'results': matched})
