"""
ecolens-ml — AussieEcoLense inference (MegaDetector + SpeciesNet).

Assignment §4.1: swap models via LAMBDA_MODEL_PATH / LAMBDA_MD_MODEL_PATH.
Assignment §4.2: tag animals only (MegaDetector category 1), then classify.

Primary payload (tagging + search-by-file):
  {"action": "tag", "bucket": "ecolens-upload", "key": "uploads/.../file.jpg"}
  -> {"tags": {"Hypsiprymnodon_moschatus": 1}, "fileType": "image"}

Test payload:
  {"testLoad": true, "imageS3Key": "uploads/.../photo.jpg"}
"""

import json
import os
import tempfile

import boto3

from infer import (
    classify_image_file,
    classify_pil_image,
    extract_video_frame,
    is_video_key,
    tag_image_file,
    tag_video_file,
)
from md_loader import resolve_local_md_path
from model_loader import load_species_model, resolve_local_model_path

s3 = boto3.client('s3', region_name='ap-southeast-2')
BUCKET = os.environ.get('S3_BUCKET', 'ecolens-upload')


def _download_media(key, bucket=None):
    bucket = bucket or BUCKET
    suffix = os.path.splitext(key)[1] or '.bin'
    fd, path = tempfile.mkstemp(suffix=suffix)
    os.close(fd)
    s3.download_file(bucket, key, path)
    return path


def _handle_tag(event):
    bucket = (event.get('bucket') or BUCKET).strip()
    key = (event.get('key') or event.get('s3Key') or '').strip()
    if not key:
        raise ValueError('key is required for action=tag')

    md_path = resolve_local_md_path()
    model_path = resolve_local_model_path()
    model, device = load_species_model()

    local = _download_media(key, bucket)
    try:
        if is_video_key(key):
            tags = tag_video_file(local, md_path, model, device)
            file_type = 'video'
        else:
            tags = tag_image_file(local, md_path, model, device)
            file_type = 'image'
    finally:
        os.remove(local)

    return {
        'tags': tags,
        'fileType': file_type,
        'modelPath': model_path,
        'mdPath': md_path,
        'device': device,
    }


def _handle_test_load(event):
    md_path = resolve_local_md_path()
    model_path = resolve_local_model_path()
    model, device = load_species_model()

    result = {
        'modelPath': model_path,
        'mdPath': md_path,
        'lambdaModelPath': os.environ.get('LAMBDA_MODEL_PATH'),
        'lambdaMdModelPath': os.environ.get('LAMBDA_MD_MODEL_PATH'),
        'device': device,
        'loaded': True,
    }

    tests = {}
    image_key = event.get('imageS3Key')
    if image_key:
        local = _download_media(image_key)
        try:
            tests['image'] = classify_image_file(local, model, device)
            tests['image']['s3Key'] = image_key
            tests['imageTags'] = tag_image_file(local, md_path, model, device)
        finally:
            os.remove(local)

    video_key = event.get('videoS3Key')
    if video_key:
        local = _download_media(video_key)
        try:
            frame = extract_video_frame(local, frame_index=0)
            pred = classify_pil_image(frame, model, device)
            tests['video'] = {**pred, 's3Key': video_key, 'frame': 0}
            tests['videoTags'] = tag_video_file(local, md_path, model, device)
        finally:
            os.remove(local)

    result['tests'] = tests
    return result


def lambda_handler(event, context):
    if isinstance(event, str):
        event = json.loads(event)

    if event.get('action') == 'tag':
        return _handle_tag(event)

    if event.get('testLoad'):
        return _handle_test_load(event)

    return {
        'error': 'Use action=tag or testLoad=true',
        'loaded': False,
    }
