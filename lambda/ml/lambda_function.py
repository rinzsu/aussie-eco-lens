"""
P2-03 — ML model management: load model.pt (fine-tuned SpeciesNet) from S3.

Model is downloaded once per cold start to /tmp and cached in memory.
Swap models without code changes by updating LAMBDA_MODEL_PATH in env vars.

Supported invocation payloads:

  1. Image inference via S3 key:
     { "s3Key": "uploads/<checksum>/photo.jpg" }
     -> { "species": "Macropus_giganteus", "confidence": 0.94 }

  2. Image inference via base64 bytes (used for video frames by tagging Lambda):
     { "imageBase64": "<base64-encoded JPEG>" }
     -> { "species": "Felis_catus", "confidence": 0.87 }

  3. Model load test / health check (backward compat):
     { "testLoad": true, "imageS3Key": "uploads/<checksum>/photo.jpg" }
     -> { "loaded": true, "device": "cpu", "tests": { "image": { ... } } }

Environment variables:
  S3_BUCKET          — bucket containing model.pt and media files
  LAMBDA_MODEL_PATH  — S3 key or full s3:// URI for model.pt
                       e.g. models/model.pt  or  s3://ecolens-upload/models/model.pt
"""

import base64
import io
import os
import tempfile

import boto3
from PIL import Image

from infer import classify_image_file, classify_pil_image, extract_video_frame
from model_loader import load_species_model, resolve_local_model_path

s3 = boto3.client('s3', region_name='ap-southeast-2')
BUCKET = os.environ.get('S3_BUCKET', 'ecolens-upload')


def _download_media(key):
    """Download an S3 object to a temp file and return its local path."""
    suffix = os.path.splitext(key)[1] or '.bin'
    fd, path = tempfile.mkstemp(suffix=suffix)
    os.close(fd)
    s3.download_file(BUCKET, key, path)
    return path


def _infer_s3(s3_key, model, device):
    """Download image from S3, run species classifier, return prediction."""
    local = _download_media(s3_key)
    try:
        result = classify_image_file(local, model, device)
        result['s3Key'] = s3_key
        return result
    finally:
        os.remove(local)


def _infer_base64(image_b64, model, device):
    """Decode base64 JPEG, run species classifier, return prediction."""
    image_bytes = base64.b64decode(image_b64)
    img = Image.open(io.BytesIO(image_bytes))
    return classify_pil_image(img, model, device)


def lambda_handler(event, context):
    # Load model — cached in memory after first cold start
    model_path = resolve_local_model_path()
    model, device = load_species_model()

    # ── Mode 1: inference from S3 key ────────────────────────────────────────
    # Called by ecolens-tag-species for images
    s3_key = event.get('s3Key')
    if s3_key:
        pred = _infer_s3(s3_key, model, device)
        return {
            'species':    pred['species'],
            'confidence': pred['confidence'],
            's3Key':      s3_key,
        }

    # ── Mode 2: inference from base64 image bytes ─────────────────────────────
    # Called by ecolens-tag-species for video frames (avoids temp S3 writes)
    image_b64 = event.get('imageBase64')
    if image_b64:
        pred = _infer_base64(image_b64, model, device)
        return {
            'species':    pred['species'],
            'confidence': pred['confidence'],
        }

    # ── Mode 3: health check / testLoad (backward compat) ────────────────────
    result = {
        'modelPath':       model_path,
        'lambdaModelPath': os.environ.get('LAMBDA_MODEL_PATH'),
        'device':          device,
        'loaded':          True,
    }

    if not event.get('testLoad'):
        return result

    tests = {}

    image_key = event.get('imageS3Key')
    if image_key:
        local = _download_media(image_key)
        try:
            tests['image'] = classify_image_file(local, model, device)
            tests['image']['s3Key'] = image_key
        finally:
            os.remove(local)

    video_key = event.get('videoS3Key')
    if video_key:
        local = _download_media(video_key)
        try:
            frame = extract_video_frame(local, frame_index=0)
            pred = classify_pil_image(frame, model, device)
            tests['video'] = {**pred, 's3Key': video_key, 'frame': 0}
        finally:
            os.remove(local)

    result['tests'] = tests
    return result
