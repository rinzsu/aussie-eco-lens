"""Firestore JWT auth via cryptography (Klayers layer — do not bundle rsa/pyasn1)."""

import base64
import json
import os
import time
import urllib.parse
import urllib.request

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding


def _b64url(data):
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode()


def _create_jwt(sa_info):
    now = int(time.time())
    header = _b64url(json.dumps({'alg': 'RS256', 'typ': 'JWT'}, separators=(',', ':')).encode())
    payload = _b64url(json.dumps({
        'iss': sa_info['client_email'],
        'scope': 'https://www.googleapis.com/auth/datastore',
        'aud': 'https://oauth2.googleapis.com/token',
        'iat': now,
        'exp': now + 3600,
    }, separators=(',', ':')).encode())
    message = f'{header}.{payload}'.encode()
    private_key = serialization.load_pem_private_key(
        sa_info['private_key'].encode(), password=None
    )
    signature = private_key.sign(message, padding.PKCS1v15(), hashes.SHA256())
    return f'{header}.{payload}.{_b64url(signature)}'


def get_access_token():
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
