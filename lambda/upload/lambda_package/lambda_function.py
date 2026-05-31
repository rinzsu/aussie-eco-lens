import json
import boto3
import os
import urllib.request
import urllib.parse
import base64
import time
from datetime import datetime, timezone
import rsa
from pyasn1.codec.ber import decoder as asn1_decoder

s3 = boto3.client('s3', region_name='ap-southeast-2')
BUCKET = os.environ['S3_BUCKET']
ALLOWED_TYPES = {
    'image/jpeg', 'image/png', 'image/gif', 'image/webp',
    'video/mp4', 'video/quicktime', 'video/x-msvideo'
}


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

    # Google SA keys are PKCS#8 PEM — extract inner RSA (PKCS#1) DER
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


def firestore_find(project_id, checksum, token):
    url = (
        'https://firestore.googleapis.com/v1/projects/'
        + project_id
        + '/databases/(default)/documents:runQuery'
    )
    query = {
        'structuredQuery': {
            'from': [{'collectionId': 'files'}],
            'where': {
                'fieldFilter': {
                    'field': {'fieldPath': 'checksum'},
                    'op': 'EQUAL',
                    'value': {'stringValue': checksum},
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
            'Content-Type': 'application/json',
        },
    )
    with urllib.request.urlopen(req) as r:
        results = json.loads(r.read())
    if results and 'document' in results[0]:
        fields = results[0]['document']['fields']
        return fields.get('fileUrl', {}).get('stringValue')
    return None


def firestore_save(project_id, checksum, data, token):
    url = (
        'https://firestore.googleapis.com/v1/projects/'
        + project_id
        + '/databases/(default)/documents/files/'
        + checksum
    )
    fields = {k: {'stringValue': v} for k, v in data.items()}
    req = urllib.request.Request(
        url,
        data=json.dumps({'fields': fields}).encode(),
        method='PATCH',
        headers={
            'Authorization': 'Bearer ' + token,
            'Content-Type': 'application/json',
        },
    )
    with urllib.request.urlopen(req):
        pass


def lambda_handler(event, context):
    if event.get('httpMethod') == 'OPTIONS':
        return cors_response(200, {})

    try:
        body = json.loads(event.get('body') or '{}')
    except json.JSONDecodeError:
        return cors_response(400, {'error': 'Invalid JSON body'})

    checksum = body.get('checksum', '').strip()
    filename = body.get('filename', '').strip()
    content_type = body.get('contentType', '').strip()

    if not checksum or not filename or not content_type:
        return cors_response(400, {'error': 'checksum, filename, and contentType are required'})

    if content_type not in ALLOWED_TYPES:
        return cors_response(400, {'error': 'Unsupported file type: ' + content_type})

    project_id = os.environ['GCP_PROJECT_ID']
    token = get_access_token()

    existing_url = firestore_find(project_id, checksum, token)
    if existing_url:
        return cors_response(409, {'existingUrl': existing_url})

    s3_key = 'uploads/' + checksum + '/' + filename
    file_url = 'https://' + BUCKET + '.s3.ap-southeast-2.amazonaws.com/' + s3_key

    presigned_url = s3.generate_presigned_url(
        'put_object',
        Params={'Bucket': BUCKET, 'Key': s3_key, 'ContentType': content_type},
        ExpiresIn=300,
    )

    firestore_save(project_id, checksum, {
        'checksum': checksum,
        'filename': filename,
        'contentType': content_type,
        'fileUrl': file_url,
        's3Key': s3_key,
        'status': 'pending',
        'uploadedAt': datetime.now(timezone.utc).isoformat(),
    }, token)

    return cors_response(200, {
        'presignedUrl': presigned_url,
        'fileUrl': file_url,
        's3Key': s3_key,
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
