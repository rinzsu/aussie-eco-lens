"""
P2-03 — ML model management: load model.pt from S3 via LAMBDA_MODEL_PATH.

Swap models by changing LAMBDA_MODEL_PATH in Lambda configuration (no code deploy).

Other Lambdas (e.g. P2-02 tagging) invoke this function with testLoad to run inference.

Test event:
{
  "testLoad": true,
  "imageS3Key": "uploads/<checksum>/photo.jpg",
  "videoS3Key": "uploads/<checksum>/clip.mp4"
}
"""

import os
import tempfile

import boto3

from infer import classify_image_file, classify_pil_image, extract_video_frame
from model_loader import load_species_model, resolve_local_model_path

s3 = boto3.client('s3', region_name='ap-southeast-2')
BUCKET = os.environ.get('S3_BUCKET', 'ecolens-upload')


def _download_media(key):
    suffix = os.path.splitext(key)[1] or '.bin'
    fd, path = tempfile.mkstemp(suffix=suffix)
    os.close(fd)
    s3.download_file(BUCKET, key, path)
    return path


def lambda_handler(event, context):
    model_path = resolve_local_model_path()
    model, device = load_species_model()

    result = {
        'modelPath': model_path,
        'lambdaModelPath': os.environ.get('LAMBDA_MODEL_PATH'),
        'device': device,
        'loaded': True,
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
