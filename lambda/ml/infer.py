"""Run species classification on an image (480x480, same as AussieEcoLense/batch.py)."""

import numpy as np
import torch
import torchvision.transforms as transforms
from PIL import Image

from species_classes import SPECIES_CLASSES

TRANSFORM = transforms.Compose([
    transforms.Resize((480, 480)),
    transforms.ToTensor(),
])


def classify_pil_image(img, model, device):
    """Return top species label and confidence."""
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


def extract_video_frame(video_path, frame_index=0):
    """Extract a single frame for model input (assignment: video = frame-based)."""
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
