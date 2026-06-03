#!/usr/bin/env python3
"""
Local P2-03 test — model load from LAMBDA_MODEL_PATH with one image and one video.

Examples:
  export LAMBDA_MODEL_PATH=s3://ecolens-upload/models/model.pt
  export AWS_DEFAULT_REGION=ap-southeast-2
  python test_load.py --image ./sample.jpg --video ./sample.mp4

  # Or local weights (no S3):
  export LAMBDA_MODEL_PATH=/path/to/model.pt
  python test_load.py --image ./sample.jpg --video ./sample.mp4
"""

import argparse
import os
import sys

# Allow running from repo: lambda/ml/
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))


def _ensure_local_path(path_arg):
    """If LAMBDA_MODEL_PATH is local file, use it; else model_loader downloads from S3."""
    raw = os.environ.get('LAMBDA_MODEL_PATH', '')
    if raw.startswith('s3://'):
        return
    if raw and os.path.isfile(raw):
        return
    if path_arg and os.path.isfile(path_arg):
        os.environ['LAMBDA_MODEL_PATH'] = os.path.abspath(path_arg)
        return
    raise SystemExit('Set LAMBDA_MODEL_PATH to s3://... or pass --model with a local model.pt')


def main():
    parser = argparse.ArgumentParser(description='P2-03 model load test')
    parser.add_argument('--image', required=True, help='Path to test image')
    parser.add_argument('--video', required=True, help='Path to test video')
    parser.add_argument('--model', help='Local model.pt (sets LAMBDA_MODEL_PATH)')
    args = parser.parse_args()

    if args.model:
        os.environ['LAMBDA_MODEL_PATH'] = os.path.abspath(args.model)
    elif not os.environ.get('LAMBDA_MODEL_PATH'):
        parser.error('Set LAMBDA_MODEL_PATH or pass --model')

    _ensure_local_path(args.model or os.environ['LAMBDA_MODEL_PATH'])

    from model_loader import load_species_model, resolve_local_model_path
    from infer import classify_image_file, extract_video_frame, classify_pil_image

    if os.environ['LAMBDA_MODEL_PATH'].startswith('s3://'):
        local = resolve_local_model_path()
        print('Downloaded model to', local)
    else:
        print('Using local model', os.environ['LAMBDA_MODEL_PATH'])

    model, device = load_species_model()
    print('Model loaded on', device)

    img_result = classify_image_file(args.image, model, device)
    print('Image test:', img_result)

    frame = extract_video_frame(args.video, frame_index=0)
    vid_result = classify_pil_image(frame, model, device)
    print('Video test (frame 0):', vid_result)
    print('P2-03 local tests passed.')


if __name__ == '__main__':
    main()
