#!/usr/bin/env python3
"""
Local P2-03 test — load model from LAMBDA_MODEL_PATH and run inference.

Examples:
  export LAMBDA_MODEL_PATH=s3://ecolens-upload/models/model.pt
  export AWS_DEFAULT_REGION=ap-southeast-2
  python test_load.py --image /path/to/test.jpg
  python test_load.py --image test.jpg --video test.mp4
"""

import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))


def main():
    parser = argparse.ArgumentParser(description='P2-03 model load + inference test')
    parser.add_argument('--image', required=True, help='Path to test image')
    parser.add_argument('--video', help='Optional path to test video (first frame)')
    parser.add_argument('--model', help='Local model.pt (sets LAMBDA_MODEL_PATH)')
    args = parser.parse_args()

    if args.model:
        os.environ['LAMBDA_MODEL_PATH'] = os.path.abspath(args.model)
    if not os.environ.get('LAMBDA_MODEL_PATH'):
        parser.error('Set LAMBDA_MODEL_PATH or pass --model')

    from infer import classify_image_file, classify_pil_image, extract_video_frame
    from model_loader import load_species_model, resolve_local_model_path

    print('Model path:', resolve_local_model_path())
    model, device = load_species_model()
    print('Loaded on', device)

    img = classify_image_file(args.image, model, device)
    print('Image:', img)

    if args.video:
        frame = extract_video_frame(args.video, 0)
        vid = classify_pil_image(frame, model, device)
        print('Video (frame 0):', vid)

    print('Done.')


if __name__ == '__main__':
    main()
