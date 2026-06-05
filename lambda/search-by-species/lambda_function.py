"""
ecolens-search-by-species — Search files by species tag (P3-03).

GET /files/search/species?species={name}
Returns all Firestore documents where tags[species] >= 1.
Images: returns thumbnailUrl + fileUrl.
Videos: returns fileUrl only.
"""

import base64
import json
import os
import time
import urllib.parse
import urllib.request

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding

from species_names import resolve_tag, tag_count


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


def cors_response(status_code, body):
    return {
        'statusCode': status_code,
        'headers': {
            'Access-Control-Allow-Origin':  '*',
            'Access-Control-Allow-Headers': 'Content-Type,Authorization',
            'Access-Control-Allow-Methods': 'GET,OPTIONS',
            'Content-Type': 'application/json',
        },
        'body': json.dumps(body),
    }


def lambda_handler(event, context):
    if event.get('httpMethod') == 'OPTIONS':
        return cors_response(200, {})

    params  = event.get('queryStringParameters') or {}
    species_input = params.get('species', '').strip()

    if not species_input:
        return cors_response(400, {'error': 'Missing required query parameter: species'})

    species = resolve_tag(species_input)
    if not species:
        return cors_response(400, {'error': f'Unknown or excluded species: {species_input}'})

    project_id = os.environ['GCP_PROJECT_ID']
    token      = get_access_token()
    documents  = get_all_files(project_id, token)

    matched = []
    for doc in documents:
        fields      = doc.get('fields', {})
        doc_tags    = fields.get('tags', {})

        if 'mapValue' not in doc_tags:
            continue

        doc_tag_map = {}
        for k, v in doc_tags['mapValue'].get('fields', {}).items():
            if 'integerValue' in v:
                doc_tag_map[k] = int(v['integerValue'])
            elif 'doubleValue' in v:
                doc_tag_map[k] = int(float(v['doubleValue']))
            elif 'stringValue' in v:
                doc_tag_map[k] = 1

        if tag_count(doc_tag_map, species) < 1:
            continue

        file_url      = fields.get('fileUrl',      {}).get('stringValue', '')
        thumbnail_url = fields.get('thumbnailUrl', {}).get('stringValue', '')
        content_type  = fields.get('contentType',  {}).get('stringValue', '')
        filename      = fields.get('filename',     {}).get('stringValue', '')

        if 'video' in content_type:
            matched.append({'type': 'video', 'fileUrl': file_url, 'name': filename})
        else:
            matched.append({'type': 'image', 'thumbnailUrl': thumbnail_url, 'fileUrl': file_url, 'name': filename})

    return cors_response(200, {'results': matched})
