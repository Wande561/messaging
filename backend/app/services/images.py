"""Validation and canonicalisation of uploaded profile pictures."""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from io import BytesIO

from PIL import Image, UnidentifiedImageError

# Pillow refuses to decode images above this many pixels unless raised.
Image.MAX_IMAGE_PIXELS = 40_000_000

ALLOWED_MAGIC = (
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", "image/png"),
    (b"GIF87a", "image/gif"),
    (b"GIF89a", "image/gif"),
)
MAX_SOURCE_DIMENSION = 8192


class ImageValidationError(ValueError):
    def __init__(self, detail: str, status_code: int) -> None:
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


@dataclass(frozen=True)
class ProcessedImage:
    data: bytes
    content_type: str
    width: int
    height: int
    checksum: str


def _sniff_content_type(data: bytes) -> str:
    for magic, content_type in ALLOWED_MAGIC:
        if data.startswith(magic):
            return content_type
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    raise ImageValidationError("Unsupported image type. Use JPEG, PNG, GIF, or WebP.", 415)


def process_avatar(data: bytes, *, max_bytes: int, max_dimension: int) -> ProcessedImage:
    if not data:
        raise ImageValidationError("The uploaded file is empty.", 400)
    if len(data) > max_bytes:
        raise ImageValidationError(
            f"Image is too large. The maximum size is {max_bytes // (1024 * 1024)} MB.", 413
        )

    # Check the magic bytes before handing the payload to an image decoder.
    _sniff_content_type(data)

    try:
        with Image.open(BytesIO(data)) as probe:
            probe.verify()
        with Image.open(BytesIO(data)) as image:
            image.load()
            width, height = image.size
            if width < 1 or height < 1:
                raise ImageValidationError("The image has invalid dimensions.", 400)
            if width > MAX_SOURCE_DIMENSION or height > MAX_SOURCE_DIMENSION:
                raise ImageValidationError("The image dimensions are too large.", 400)
            if width * height > Image.MAX_IMAGE_PIXELS:
                raise ImageValidationError("The image has too many pixels.", 400)
            has_alpha = image.mode in {"RGBA", "LA"} or "transparency" in image.info
            working = image.convert("RGBA" if has_alpha else "RGB")
            working.thumbnail((max_dimension, max_dimension), Image.Resampling.LANCZOS)

            output = BytesIO()
            working.save(output, format="WEBP", quality=85, method=4)
            rendered = output.getvalue()
    except ImageValidationError:
        raise
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise ImageValidationError("The uploaded file is not a valid image.", 415) from exc

    return ProcessedImage(
        data=rendered,
        content_type="image/webp",
        width=working.width,
        height=working.height,
        checksum=hashlib.sha256(rendered).hexdigest(),
    )
