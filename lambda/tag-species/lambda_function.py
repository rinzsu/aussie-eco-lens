"""
ecolens-tag-species — S3-triggered ML tagging Lambda (P2-02).

Triggered on new objects under uploads/.
- Images: run Rekognition detect_labels directly from S3.
- Videos: download, extract 1 frame/sec with OpenCV, run Rekognition on each frame.

Two Rekognition modes:
  - REKOGNITION_MODEL_ARN not set → built-in detect_labels, filtered to animals only
  - REKOGNITION_MODEL_ARN set     → detect_custom_labels (animal-only model, no filtering needed)

Detected tags are saved to Firestore files/{checksum}.tags (mapValue).

Environment variables:
  S3_BUCKET              — e.g. ecolens-upload
  GCP_PROJECT_ID         — GCP project ID
  FIRESTORE_CREDENTIALS  — service account JSON
  REKOGNITION_MODEL_ARN  — optional; if set, uses Rekognition Custom Labels model
  SNS_TOPIC_ARN          — optional; if set, publishes species alerts to this SNS topic
"""

import base64
import json
import os
import re
import tempfile
import time
import urllib.parse
import urllib.request

import boto3
import cv2
import rsa
from pyasn1.codec.ber import decoder as asn1_decoder

REGION = 'ap-southeast-2'
UPLOAD_PREFIX = 'uploads/'
THUMB_PREFIX = 'thumbnails/'

IMAGE_EXTENSIONS = {'.jpg', '.jpeg', '.png', '.gif', '.webp'}
VIDEO_EXTENSIONS = {'.mp4', '.mov', '.avi', '.webm', '.mkv', '.qt'}

s3 = boto3.client('s3', region_name=REGION)
rekognition = boto3.client('rekognition', region_name=REGION)
sns = boto3.client('sns', region_name=REGION)
BUCKET = os.environ.get('S3_BUCKET', 'ecolens-upload')

# Mapping from scientific names (as returned by the custom Rekognition model)
# to human-readable common names. Keys must be lowercase with underscores.
SCIENTIFIC_TO_COMMON = {
    # Mammals
    'felis_catus':                  'cat',
    'sus_scrofa':                   'pig',
    'canis_lupus_familiaris':       'dog',
    'canis_familiaris':             'dog',
    'canis_dingo':                  'dingo',
    'canis_lupus':                  'wolf',
    'vulpes_vulpes':                'red fox',
    'oryctolagus_cuniculus':        'rabbit',
    'macropus_giganteus':           'eastern grey kangaroo',
    'macropus_rufus':               'red kangaroo',
    'macropus_fuliginosus':         'western grey kangaroo',
    'wallabia_bicolor':             'swamp wallaby',
    'notamacropus_rufogriseus':     'red-necked wallaby',
    'vombatus_ursinus':             'common wombat',
    'lasiorhinus_latifrons':        'southern hairy-nosed wombat',
    'phascolarctos_cinereus':       'koala',
    'tachyglossus_aculeatus':       'short-beaked echidna',
    'ornithorhynchus_anatinus':     'platypus',
    'dasyurus_viverrinus':          'eastern quoll',
    'dasyurus_maculatus':           'spotted-tail quoll',
    'sarcophilus_harrisii':         'tasmanian devil',
    'perameles_gunnii':             'eastern barred bandicoot',
    'isoodon_macrourus':            'northern brown bandicoot',
    'hypsiprymnodon_moschatus':     'musky rat-kangaroo',
    'bettongia_penicillata':        'brush-tailed bettong',
    'potorous_tridactylus':         'long-nosed potoroo',
    'pseudocheirus_peregrinus':     'common ringtail possum',
    'trichosurus_vulpecula':        'common brushtail possum',
    'petaurus_breviceps':           'sugar glider',
    'cercartetus_nanus':            'eastern pygmy possum',
    'bos_taurus':                   'cattle',
    'equus_caballus':               'horse',
    'ovis_aries':                   'sheep',
    'capra_hircus':                 'goat',
    'cervus_elaphus':               'red deer',
    'dama_dama':                    'fallow deer',
    'muntiacus_reevesi':            'reeve\'s muntjac',
    # Birds
    'orthonyx_spaldingii':          'chowchilla',
    'orthonyx_temminckii':          'southern logrunner',
    'dromaius_novaehollandiae':     'emu',
    'alectura_lathami':             'australian brushturkey',
    'coturnix_ypsilophora':         'brown quail',
    'threskiornis_molucca':         'australian white ibis',
    'grus_rubicunda':               'brolga',
    'dacelo_novaeguineae':          'laughing kookaburra',
    'dacelo_leachii':               'blue-winged kookaburra',
    'corvus_coronoides':            'australian raven',
    'gymnorhina_tibicen':           'australian magpie',
    'grallina_cyanoleuca':          'magpie-lark',
    'artamus_cyanopterus':          'dusky woodswallow',
    'cacatua_galerita':             'sulphur-crested cockatoo',
    'cacatua_roseicapilla':         'galah',
    'melopsittacus_undulatus':      'budgerigar',
    'trichoglossus_moluccanus':     'rainbow lorikeet',
    'strigops_habroptilus':         'kakapo',
    # Reptiles
    'varanus_varius':               'lace monitor',
    'varanus_gouldii':              'sand goanna',
    'tiliqua_scincoides':           'eastern bluetongue lizard',
    'pogona_barbata':               'eastern bearded dragon',
    'morelia_spilota':              'carpet python',
    'pseudonaja_textilis':          'eastern brown snake',
    'notechis_scutatus':            'tiger snake',
    'oxyuranus_microlepidotus':     'inland taipan',
    'crocodylus_johnstoni':         'freshwater crocodile',
    'crocodylus_porosus':           'saltwater crocodile',
    # Frogs
    'litoria_caerulea':             'green tree frog',
    'litoria_ewingii':              'brown tree frog',
    'uperoleia_laevigata':          'smooth toadlet',
}


def normalise_tag_name(raw_name: str) -> str:
    """
    Convert a raw Rekognition label name to a human-readable tag.
    Priority:
      1. Explicit scientific → common mapping above.
      2. Fallback: replace underscores with spaces and lowercase.
         e.g. 'Sus_scrofa' → 'sus scrofa'  (still scientific but readable)
    """
    key = raw_name.lower().replace(' ', '_')
    if key in SCIENTIFIC_TO_COMMON:
        return SCIENTIFIC_TO_COMMON[key]
    # Fallback: underscores → spaces, lowercase
    return raw_name.lower().replace('_', ' ')


# Labels to always exclude when using the built-in Rekognition model.
# The parent-hierarchy check (Animal in parents) is the primary filter;
# this blocklist catches edge cases that slip through.
NON_ANIMAL_LABELS = {
    'nature', 'outdoors', 'outdoor', 'plant', 'vegetation', 'tree', 'land',
    'jungle', 'rainforest', 'woodland', 'forest', 'water', 'sky', 'machine',
    'wheel', 'vehicle', 'transportation', 'technology', 'building', 'ground',
    'field', 'grass', 'soil', 'dirt', 'rock', 'stone', 'path', 'road',
    'light', 'darkness', 'night', 'shadow', 'landscape', 'scenery',
    'environment', 'habitat', 'terrain', 'flora', 'fungus', 'mushroom',
    'weather', 'person', 'human', 'face', 'body', 'clothing', 'accessories',
    'electronics', 'furniture', 'food', 'drink', 'sport', 'art',
    'text', 'symbol', 'logo', 'sign', 'label',
}


# ── Firestore auth ────────────────────────────────────────────────────────────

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


# ── Firestore write ───────────────────────────────────────────────────────────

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


# ── Key helpers ───────────────────────────────────────────────────────────────

def parse_upload_key(key):
    """uploads/{checksum}/{filename} -> (checksum, filename) or None."""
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


# ── Rekognition helpers ───────────────────────────────────────────────────────

def _is_animal_label(label):
    """
    Returns True if this Rekognition label represents an animal.
    Two checks:
      1. Label name not in NON_ANIMAL_LABELS blocklist.
      2. 'Animal' appears somewhere in the label's parent hierarchy
         (or the label itself is 'Animal').
    """
    name = label['Name'].lower()
    if name in NON_ANIMAL_LABELS:
        return False
    parents = {p.get('Name', '') for p in label.get('Parents', [])}
    return 'Animal' in parents or label['Name'] == 'Animal'


def _labels_to_tags(labels, is_custom):
    """
    Convert Rekognition label list to {species: count} dict.

    - Custom Labels model: already trained on animals only — no filtering needed,
      count each detected label occurrence.
    - Built-in model: filter to animal labels only via parent hierarchy +
      blocklist, then use instance count for accurate numbers (e.g. 3 kangaroos).
    """
    tags = {}
    if is_custom:
        # Custom Labels only returns what the model was trained on — trust it fully.
        # normalise_tag_name maps scientific names (e.g. 'Felis_catus') → common names ('cat').
        for label in labels:
            name = normalise_tag_name(label['Name'])
            tags[name] = tags.get(name, 0) + 1
    else:
        # Built-in model returns everything — keep animals only.
        for label in labels:
            if not _is_animal_label(label):
                continue
            name = normalise_tag_name(label['Name'])
            # Use actual bounding-box instance count where available
            # (e.g. 8 cattle detected in one frame → count = 8).
            count = max(len(label.get('Instances', [])), 1)
            tags[name] = tags.get(name, 0) + count
    return tags


def _get_model_arn():
    return os.environ.get('REKOGNITION_MODEL_ARN', '').strip()


def detect_labels_s3(bucket, key):
    """Run Rekognition on an S3 image object."""
    model_arn = _get_model_arn()
    kwargs = {
        'Image': {'S3Object': {'Bucket': bucket, 'Name': key}},
        'MaxLabels': 20,
        'MinConfidence': 70,
    }
    if model_arn:
        kwargs['ProjectVersionArn'] = model_arn
        resp = rekognition.detect_custom_labels(**kwargs)
        return _labels_to_tags(resp.get('CustomLabels', []), is_custom=True)
    resp = rekognition.detect_labels(**kwargs)
    return _labels_to_tags(resp.get('Labels', []), is_custom=False)


def detect_labels_bytes(image_bytes):
    """Run Rekognition on raw image bytes (used for video frames)."""
    model_arn = _get_model_arn()
    kwargs = {
        'Image': {'Bytes': image_bytes},
        'MaxLabels': 20,
        'MinConfidence': 70,
    }
    if model_arn:
        kwargs['ProjectVersionArn'] = model_arn
        resp = rekognition.detect_custom_labels(**kwargs)
        return _labels_to_tags(resp.get('CustomLabels', []), is_custom=True)
    resp = rekognition.detect_labels(**kwargs)
    return _labels_to_tags(resp.get('Labels', []), is_custom=False)


# ── Video processing (1 frame/sec via OpenCV) ─────────────────────────────────

def extract_and_tag_video(bucket, key):
    """
    Download video, extract 1 frame/sec, run Rekognition on each frame.
    Aggregate animal tags across all frames.
    """
    with tempfile.TemporaryDirectory() as tmp:
        local_video = os.path.join(tmp, 'video')
        s3.download_file(bucket, key, local_video)

        cap = cv2.VideoCapture(local_video)
        fps = cap.get(cv2.CAP_PROP_FPS) or 25
        frame_interval = max(int(fps), 1)

        aggregated = {}
        frame_idx = 0
        frames_processed = 0

        while True:
            ret, frame = cap.read()
            if not ret:
                break
            if frame_idx % frame_interval == 0:
                ok, encoded = cv2.imencode('.jpg', frame, [int(cv2.IMWRITE_JPEG_QUALITY), 85])
                if ok:
                    frame_tags = detect_labels_bytes(encoded.tobytes())
                    for name, count in frame_tags.items():
                        aggregated[name] = aggregated.get(name, 0) + count
                    frames_processed += 1
            frame_idx += 1

        cap.release()
        print(f'video: processed {frames_processed} frames (1/sec) from {key}')
        return aggregated


# ── SNS publish ───────────────────────────────────────────────────────────────

def _species_topic_arn(species):
    """Get or create an SNS topic for this species."""
    safe = re.sub(r'[^a-zA-Z0-9-_]', '-', species.lower().strip())
    safe = re.sub(r'-+', '-', safe).strip('-')
    resp = sns.create_topic(Name=f'ecolens-species-{safe}')
    return resp['TopicArn']


def publish_sns_alerts(tags):
    """Publish a notification for each detected species."""
    for species in tags:
        try:
            topic_arn = _species_topic_arn(species)
            sns.publish(
                TopicArn=topic_arn,
                Subject=f'New observation: {species}',
                Message=f'A new file was uploaded containing "{species}". Log in to EcoLens to view it.',
            )
            print('sns alert published for species:', species, '->', topic_arn)
        except Exception as err:
            print('sns publish failed for', species, str(err))


def public_s3_url(bucket, key):
    return f'https://{bucket}.s3.{REGION}.amazonaws.com/{key}'


# ── Main processing ───────────────────────────────────────────────────────────

def call_ml_lambda(bucket, key):
    """Invoke ecolens-ml (model.pt + MegaDetector) and return (tags, file_type)."""
    lam = boto3.client('lambda', region_name=REGION)
    payload = json.dumps({'action': 'tag', 'bucket': bucket, 'key': key})
    resp = lam.invoke(
        FunctionName='ecolens-ml',
        InvocationType='RequestResponse',
        Payload=payload.encode(),
    )
    result = json.loads(resp['Payload'].read())
    if resp.get('FunctionError'):
        raise RuntimeError(f'ecolens-ml error: {result}')
    return result.get('tags', {}), result.get('fileType', 'image')


def process_object(bucket, key):
    if key.startswith(THUMB_PREFIX):
        print('skip: thumbnail object', key)
        return {'skipped': True, 'reason': 'thumbnail prefix'}

    parsed = parse_upload_key(key)
    if not parsed:
        print('skip: not an uploads/ key', key)
        return {'skipped': True, 'reason': 'invalid key'}

    checksum, filename = parsed

    if not is_video_key(key) and not is_image_key(key):
        print('skip: unsupported file type', key)
        return {'skipped': True, 'reason': 'unsupported type'}

    raw_tags, file_type = call_ml_lambda(bucket, key)
    # Normalise scientific names to common names (e.g. Canis_dingo → dingo)
    tags = {}
    for species, count in raw_tags.items():
        name = normalise_tag_name(species)
        tags[name] = tags.get(name, 0) + count

    print(f'detected animal tags for {checksum}: {tags}')

    file_url = public_s3_url(bucket, key)
    # For videos the thumbnail is always a .jpg, regardless of the source extension
    thumb_filename = filename.rsplit('.', 1)[0] + '.jpg' if is_video_key(key) else filename
    thumbnail_url = public_s3_url(bucket, THUMB_PREFIX + checksum + '/' + thumb_filename)

    project_id = os.environ['GCP_PROJECT_ID']
    token = get_access_token()
    firestore_patch_tags(project_id, checksum, tags, token, file_type, file_url, thumbnail_url)
    print('tags saved to firestore:', checksum, tags)

    if tags:
        publish_sns_alerts(tags)

    return {'checksum': checksum, 'sourceKey': key, 'fileType': file_type, 'tags': tags}


def parse_event(event):
    """Return list of (bucket, key) from S3 direct trigger or EventBridge format."""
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
            print('error processing', key, str(err))
            results.append({'key': key, 'error': str(err)})
    return {'processed': len(results), 'results': results}
