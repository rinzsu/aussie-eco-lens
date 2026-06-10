import json
import os
import urllib.request
import urllib.parse
import base64
import time


def base64url_encode(data):
    if isinstance(data, str):
        data = data.encode()
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode()


def get_access_token():
    sa_info = json.loads(os.environ['FIRESTORE_CREDENTIALS'])
    now = int(time.time())

    header  = base64url_encode(json.dumps({'alg': 'RS256', 'typ': 'JWT'}))
    payload = base64url_encode(json.dumps({
        'iss':   sa_info['client_email'],
        'scope': 'https://www.googleapis.com/auth/datastore',
        'aud':   'https://oauth2.googleapis.com/token',
        'iat':   now,
        'exp':   now + 3600,
    }))

    message = f'{header}.{payload}'.encode()

    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import padding

    private_key = serialization.load_pem_private_key(
        sa_info['private_key'].encode(), password=None,
    )
    signature = private_key.sign(message, padding.PKCS1v15(), hashes.SHA256())

    jwt = f'{header}.{payload}.{base64url_encode(signature)}'

    data = urllib.parse.urlencode({
        'grant_type': 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        'assertion':  jwt,
    }).encode()
    req = urllib.request.Request(
        'https://oauth2.googleapis.com/token',
        data=data,
        headers={'Content-Type': 'application/x-www-form-urlencoded'},
    )
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read())['access_token']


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

    params        = event.get('queryStringParameters') or {}
    thumbnail_url = params.get('thumbnail', '').strip()

    if not thumbnail_url:
        return cors_response(400, {'error': 'thumbnail query parameter is required'})

    project_id = os.environ['GCP_PROJECT_ID']
    token      = get_access_token()

    url = (
        'https://firestore.googleapis.com/v1/projects/'
        + project_id
        + '/databases/ecolens/documents:runQuery'
    )
    query = {
        'structuredQuery': {
            'from':  [{'collectionId': 'files'}],
            'where': {
                'fieldFilter': {
                    'field': {'fieldPath': 'thumbnailUrl'},
                    'op':    'EQUAL',
                    'value': {'stringValue': thumbnail_url},
                }
            },
            'limit': 1,
        }
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(query).encode(),
        headers={
            'Authorization': 'Bearer ' + token,
            'Content-Type':  'application/json',
        },
    )
    with urllib.request.urlopen(req) as r:
        results = json.loads(r.read())

    if results and 'document' in results[0]:
        fields   = results[0]['document']['fields']
        file_url = fields.get('fileUrl', {}).get('stringValue')
        if file_url:
            return cors_response(200, {'fileUrl': file_url})

    return cors_response(404, {'error': 'No matching file found for that thumbnail URL'})