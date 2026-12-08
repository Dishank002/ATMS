import base64
import binascii
import json
import os
import threading
import cv2
import numpy as np
from numpy.linalg import norm

_face_app = None
_face_lock = threading.Lock()


class FaceServiceUnavailableError(RuntimeError):
    """Raised when face recognition models cannot be loaded or initialized."""


class FaceValidationError(ValueError):
    """Raised when input image data or detected faces fail validation."""


def get_face_app():
    """Lazily initialize and cache the InsightFace FaceAnalysis singleton."""
    global _face_app
    if _face_app is not None:
        return _face_app

    with _face_lock:
        if _face_app is not None:
            return _face_app
        try:
            from insightface.app import FaceAnalysis

            ctx_id = int(os.getenv("INSIGHTFACE_CTX_ID", "0"))
            instance = FaceAnalysis(name="buffalo_l")
            try:
                instance.prepare(ctx_id=ctx_id)
            except Exception:
                if ctx_id != -1:
                    instance.prepare(ctx_id=-1)
                else:
                    raise
            _face_app = instance
            return _face_app
        except Exception as exc:
            raise FaceServiceUnavailableError(
                f"Face recognition engine is unavailable: {exc}"
            ) from exc


def decode_base64_image(image_payload: str) -> np.ndarray:
    if not image_payload or not isinstance(image_payload, str):
        raise FaceValidationError("Image data is required.")

    raw_b64 = image_payload.split(",", 1)[1] if "," in image_payload else image_payload
    try:
        image_bytes = base64.b64decode(raw_b64, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise FaceValidationError("Invalid base64 image payload.") from exc

    if not image_bytes:
        raise FaceValidationError("Empty image payload.")

    np_array = np.frombuffer(image_bytes, np.uint8)
    frame = cv2.imdecode(np_array, cv2.IMREAD_COLOR)
    if frame is None or frame.size == 0:
        raise FaceValidationError("Unable to decode image frame.")
    return frame


def extract_single_face_embedding(image_payload: str) -> np.ndarray:
    frame = decode_base64_image(image_payload)
    faces = get_face_app().get(frame)
    if len(faces) != 1:
        raise FaceValidationError("Each image must contain exactly one face.")
    return np.asarray(faces[0].embedding, dtype=np.float32)


def check_liveness(frame: np.ndarray) -> bool:
    try:
        from deepface import DeepFace
    except Exception as exc:
        raise FaceServiceUnavailableError(
            f"Liveness detection engine is unavailable: {exc}"
        ) from exc

    result = DeepFace.extract_faces(
        img_path=frame,
        anti_spoofing=True,
        enforce_detection=True,
    )
    if not result:
        raise FaceValidationError("No face detected.")
    return bool(result[0].get("is_real", False))


def encode_embedding(embedding: np.ndarray) -> bytes:
    """Serialize a face embedding safely using JSON UTF-8 bytes (no pickle)."""
    vector = np.asarray(embedding, dtype=np.float32).tolist()
    return json.dumps(vector).encode("utf-8")


def decode_embedding(blob: bytes) -> np.ndarray:
    """Deserialize a safely stored face embedding."""
    if not blob:
        raise FaceValidationError("Face encoding is missing.")
    try:
        parsed = json.loads(blob.decode("utf-8"))
        arr = np.asarray(parsed, dtype=np.float32)
    except Exception as exc:
        raise FaceValidationError(
            "Stored face encoding format is invalid or legacy; please re-register your face."
        ) from exc
    if arr.ndim != 1 or arr.size == 0:
        raise FaceValidationError("Stored face encoding is invalid.")
    return arr


def cosine_similarity(vec1: np.ndarray, vec2: np.ndarray) -> float:
    denom = float(norm(vec1) * norm(vec2))
    if denom == 0.0:
        return 0.0
    return float(np.dot(vec1, vec2) / denom)
