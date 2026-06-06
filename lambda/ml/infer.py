"""
Species tagging — MegaDetector (animals only) + SpeciesNet classifier.

Matches AussieEcoLense/batch.py: category "1" = animal, then classify crops.
"""

import os
import tempfile

import numpy as np
import torch
import torchvision.transforms as transforms
from PIL import Image

from species_classes import SPECIES_CLASSES

MD_ANIMAL_CATEGORY = '1'
EXCLUDED_SPECIES = {'Homo_sapiens'}

# Module-level cache — MegaDetector is loaded once per Lambda container lifecycle.
# Without this, tag_video_file reloads the model for every frame, causing OOM.
_md_detector = None

TRANSFORM = transforms.Compose([
    transforms.Resize((480, 480)),
    transforms.ToTensor(),
])

VIDEO_EXTENSIONS = {'.mp4', '.mov', '.avi', '.webm', '.mkv', '.qt'}


def _md_conf_threshold():
    return float(os.environ.get('MD_CONF_THRESH', '0.05'))


def _species_conf_threshold():
    return float(os.environ.get('SPECIES_CONF_THRESH', '0.25'))


def classify_pil_image(img, model, device):
    img = img.convert('RGB')
    tensor = TRANSFORM(img).unsqueeze(0).permute(0, 2, 3, 1).to(device)

    with torch.no_grad():
        logits = model(tensor)
        probs = torch.softmax(logits, dim=1)[0].cpu().numpy()

    best_idx = int(np.argmax(probs))
    return {
        'species': SPECIES_CLASSES[best_idx],
        'confidence': float(probs[best_idx]),
    }


def classify_image_file(path, model, device):
    return classify_pil_image(Image.open(path), model, device)


def _run_megadetector(image_path, md_path):
    global _md_detector

    # Load detector once and reuse — avoids reloading model for every video frame
    if _md_detector is None:
        from megadetector.detection.run_detector import load_detector
        _md_detector = load_detector(md_path)

    # Call detector directly (load_and_run_detector_batch expects a string path,
    # not a PTDetector object, so we bypass it here)
    img = Image.open(image_path).convert('RGB')
    result = _md_detector.generate_detections_one_image(
        img,
        image_id=image_path,
        detection_threshold=_md_conf_threshold(),
    )
    return result.get('detections') or []


def _animal_crops(image_path, md_path):
    detections = _run_megadetector(image_path, md_path)
    conf_thresh = _md_conf_threshold()
    img = Image.open(image_path).convert('RGB')
    width, height = img.size
    crops = []

    for det in detections:
        if str(det.get('category')) != MD_ANIMAL_CATEGORY:
            continue
        conf = float(det.get('conf') or 0)
        if conf < conf_thresh:
            continue
        x, y, w, h = det['bbox']
        left = int(x * width)
        top = int(y * height)
        right = int((x + w) * width)
        bottom = int((y + h) * height)
        if right <= left or bottom <= top:
            continue
        crops.append(img.crop((left, top, right, bottom)))

    return crops


def tag_image_file(path, md_path, model, device):
    """MegaDetector animals only, then SpeciesNet on each crop."""
    crops = _animal_crops(path, md_path)
    tags = {}
    min_conf = _species_conf_threshold()

    if not crops:
        print('no animal detections for', path)
        return tags

    for crop in crops:
        pred = classify_pil_image(crop, model, device)
        species = pred['species']
        if species in EXCLUDED_SPECIES:
            continue
        if pred['confidence'] < min_conf:
            continue
        tags[species] = tags.get(species, 0) + 1

    return tags


def extract_video_frame(video_path, frame_index=0):
    import cv2

    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        raise ValueError('Could not open video: ' + video_path)

    cap.set(cv2.CAP_PROP_POS_FRAMES, frame_index)
    ok, frame = cap.read()
    cap.release()
    if not ok:
        raise ValueError('Could not read frame from video: ' + video_path)

    rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
    return Image.fromarray(rgb)


def tag_video_file(path, md_path, model, device):
    """Assignment §4.2: 1 frame/sec, tag each frame, aggregate counts."""
    import cv2

    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        raise ValueError('Could not open video: ' + path)

    fps = cap.get(cv2.CAP_PROP_FPS) or 25
    frame_interval = max(int(fps), 1)
    aggregated = {}
    frame_idx = 0
    frames_processed = 0

    with tempfile.TemporaryDirectory() as tmp:
        while True:
            ret, frame = cap.read()
            if not ret:
                break
            if frame_idx % frame_interval == 0:
                frame_path = os.path.join(tmp, f'frame_{frames_processed}.jpg')
                cv2.imwrite(frame_path, frame)
                frame_tags = tag_image_file(frame_path, md_path, model, device)
                for species, count in frame_tags.items():
                    aggregated[species] = aggregated.get(species, 0) + count
                frames_processed += 1
            frame_idx += 1

    cap.release()
    print(f'video: tagged {frames_processed} frames (1/sec) from {path}')
    return aggregated


def is_video_key(key):
    lower = key.lower()
    return any(lower.endswith(ext) for ext in VIDEO_EXTENSIONS)
