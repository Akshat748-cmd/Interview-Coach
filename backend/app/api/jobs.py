from fastapi import APIRouter, Depends, File, UploadFile

from app.api.deps import require_terms_consent
from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.db.models import User
from app.services.jd_extract import extract_jd_text

router = APIRouter(prefix="/jobs", tags=["jobs"])


@router.post("/extract")
async def extract_job_description(
    file: UploadFile = File(...),
    _: User = Depends(require_terms_consent),
    settings: Settings = Depends(get_settings),
) -> dict:
    max_bytes = settings.max_jd_extract_mb * 1024 * 1024
    data = await file.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise AppError(
            413,
            "payload_too_large",
            f"File exceeds {settings.max_jd_extract_mb} MB limit.",
        )
    text, words = extract_jd_text(data, filename=file.filename, content_type=file.content_type)
    return {"text": text, "words": words}
