import json, os, boto3, urllib.request, urllib.parse, base64, time, re

def base64url_encode(data):
    if isinstance(data, str):
        data = data.encode()
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode()

def get_access_token():
    sa_info = json.loads(os.environ['FIRESTORE_CREDENTIALS'])
    now = int(time.time())
    header  = base64url_encode(json.dumps({'alg': 'RS256', 'typ': 'JWT'}))
    payload = base64url_encode(json.dumps({'iss': sa_info['client_email'], 'scope': 'https://www.googleapis.com/auth/datastore', 'aud': 'https://oauth2.googleapis.com/token', 'iat': now, 'exp': now + 3600}))
    message = f'{header}.{payload}'.encode()
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import padding
    private_key = serialization.load_pem_private_key(sa_info['private_key'].encode(), password=None)
    signature = private_key.sign(message, padding.PKCS1v15(), hashes.SHA256())
    jwt = f'{header}.{payload}.{base64url_encode(signature)}'
    data = urllib.parse.urlencode({'grant_type': 'urn:ietf:params:oauth:grant-type:jwt-bearer', 'assertion': jwt}).encode()
    req = urllib.request.Request('https://oauth2.googleapis.com/token', data=data, headers={'Content-Type': 'application/x-www-form-urlencoded'})
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read())['access_token']

def cors_response(status_code, body):
    return {
        'statusCode': status_code,
        'headers': {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Headers': 'Content-Type,Authorization',
            'Access-Control-Allow-Methods': 'DELETE,OPTIONS',
            'Content-Type': 'application/json'
        },
        'body': json.dumps(body)
    }

def extract_s3_key(file_url, bucket):
    match = re.search(r'amazonaws\.com/(.+)', file_url)
    if match:
        path = match.group(1)
        if path.startswith(bucket + '/'):
            path = path[len(bucket) + 1:]
        return path
    return None

def delete_s3_object(s3, bucket, key):
    try:
        print(f'[S3 DELETE] bucket={bucket} key={key}')
        s3.delete_object(Bucket=bucket, Key=key)
        print(f'[S3 DELETE] success: {key}')
        return True
    except Exception as e:
        print(f'[S3 DELETE] FAILED: {key} — {e}')
        return False

def find_and_delete_firestore_doc(project_id, token, file_url):
    url = 'https://firestore.googleapis.com/v1/projects/' + project_id + '/databases/ecolens/documents:runQuery'
    query = {
        'structuredQuery': {
            'from': [{'collectionId': 'files'}],
            'where': {'fieldFilter': {'field': {'fieldPath': 'fileUrl'}, 'op': 'EQUAL', 'value': {'stringValue': file_url}}},
            'limit': 1
        }
    }
    req = urllib.request.Request(url, data=json.dumps(query).encode(), headers={'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req) as r:
        results = json.loads(r.read())
    if not results or 'document' not in results[0]:
        print(f'[FIRESTORE] doc not found for url: {file_url}')
        return False
    doc_name = results[0]['document']['name']
    print(f'[FIRESTORE] deleting: {doc_name}')
    del_req = urllib.request.Request('https://firestore.googleapis.com/v1/' + doc_name, method='DELETE', headers={'Authorization': 'Bearer ' + token})
    with urllib.request.urlopen(del_req) as r:
        r.read()
    print(f'[FIRESTORE] deleted: {doc_name}')
    return True

def lambda_handler(event, context):
    if event.get('httpMethod') == 'OPTIONS':
        return cors_response(200, {})
    try:
        body = json.loads(event.get('body') or '{}')
    except json.JSONDecodeError:
        return cors_response(400, {'error': 'Invalid JSON body'})

    urls = body.get('urls', [])
    if not urls or not isinstance(urls, list):
        return cors_response(400, {'error': 'urls must be a non-empty list'})

    print(f'[DELETE] received {len(urls)} url(s): {urls}')

    bucket = os.environ['S3_BUCKET']
    project_id = os.environ['GCP_PROJECT_ID']
    s3 = boto3.client('s3', region_name='ap-southeast-2')
    token = get_access_token()

    deleted = []
    failed = []
    for file_url in urls:
        try:
            key = extract_s3_key(file_url, bucket)
            print(f'[DELETE] url={file_url} -> key={key}')
            if key:
                delete_s3_object(s3, bucket, key)
                parts = key.split('/')
                if len(parts) >= 3 and parts[0] == 'uploads':
                    checksum = parts[1]
                    filename = parts[2]
                    base, ext = os.path.splitext(filename)
                    thumb_filename = base + '.jpg' if ext.lower() in {'.mp4', '.mov', '.avi', '.webm', '.mkv', '.qt'} else filename
                    thumb_key = f'thumbnails/{checksum}/{thumb_filename}'
                    delete_s3_object(s3, bucket, thumb_key)
            find_and_delete_firestore_doc(project_id, token, file_url)
            deleted.append(file_url)
        except Exception as e:
            print(f'[DELETE] exception for {file_url}: {e}')
            failed.append({'url': file_url, 'error': str(e)})

    print(f'[DELETE] done: deleted={len(deleted)} failed={len(failed)}')
    return cors_response(207 if failed else 200, {'deleted': len(deleted), 'failed': failed})
