"""Extract plain text from uploaded JD files (PDF, DOCX, UTF-8 TXT) with magic-byte checks."""

from __future__ import annotations

import io
import zipfile

import docx
from pypdf import PdfReader

from app.core.errors import AppError

_KNOWN_BINARY_PREFIXES = (
    b"\x89PNG\r\n\x1a\n",  # PNG
    b"\xff\xd8\xff",  # JPEG
    b"GIF87a",
    b"GIF89a",
    b"MZ",  # PE/EXE
    b"\x7fELF",  # ELF
    b"\xd0\xcf\x11\xe0",  # Legacy OLE2 .doc/.xls
    b"Rar!",
    b"\x1f\x8b",  # gzip
)


def _extract_pdf(data: bytes) -> str:
    try:
        reader = PdfReader(io.BytesIO(data))
        parts = [page.extract_text() or "" for page in reader.pages]
    except Exception as exc:
        raise AppError(400, "unreadable_file", "Could not read this PDF file.") from exc

    text = "\n".join(p.strip() for p in parts if p and p.strip()).strip()
    if not text:
        raise AppError(
            422,
            "no_text_found",
            "This PDF has no selectable text. Paste the JD instead.",
        )
    return text


def _extract_docx(data: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            if "word/document.xml" not in zf.namelist():
                raise AppError(
                    415,
                    "unsupported_media_type",
                    "Unsupported file type. Upload a PDF, DOCX, or TXT file.",
                )
        doc = docx.Document(io.BytesIO(data))
        lines: list[str] = [p.text.strip() for p in doc.paragraphs if p.text and p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                row_text = " ".join(c.text.strip() for c in row.cells if c.text and c.text.strip())
                if row_text:
                    lines.append(row_text)
    except AppError:
        raise
    except Exception as exc:
        raise AppError(400, "unreadable_file", "Could not read this DOCX file.") from exc

    text = "\n".join(lines).strip()
    if not text:
        raise AppError(422, "no_text_found", "No text found in this document. Paste the JD instead.")
    return text


def _extract_txt(data: bytes, *, filename: str | None, content_type: str | None) -> str:
    if b"\x00" in data or any(data.startswith(sig) for sig in _KNOWN_BINARY_PREFIXES):
        raise AppError(
            415,
            "unsupported_media_type",
            "Unsupported file type. Upload a PDF, DOCX, or TXT file.",
        )

    ext = (filename or "").lower().rsplit(".", 1)[-1] if filename and "." in filename else ""
    ctype = (content_type or "").split(";")[0].strip().lower()
    if ext not in {"txt", ""} and ctype not in {"text/plain", ""}:
        raise AppError(
            415,
            "unsupported_media_type",
            "Unsupported file type. Upload a PDF, DOCX, or TXT file.",
        )

    try:
        text = data.decode("utf-8").strip()
    except UnicodeDecodeError as exc:
        if ext == "txt" or ctype == "text/plain":
            raise AppError(400, "unreadable_file", "Could not read this TXT file as UTF-8.") from exc
        raise AppError(
            415,
            "unsupported_media_type",
            "Unsupported file type. Upload a PDF, DOCX, or TXT file.",
        ) from exc

    if not text:
        raise AppError(422, "no_text_found", "This file is empty. Paste the JD instead.")
    return text


def extract_jd_text(
    data: bytes,
    *,
    filename: str | None = None,
    content_type: str | None = None,
) -> tuple[str, int]:
    """Extract text from PDF, DOCX, or UTF-8 TXT using magic-byte detection."""
    if not data:
        raise AppError(422, "no_text_found", "This file is empty. Paste the JD instead.")

    if data.startswith(b"%PDF-"):
        text = _extract_pdf(data)
    elif data.startswith((b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")):
        text = _extract_docx(data)
    else:
        text = _extract_txt(data, filename=filename, content_type=content_type)

    return text, len(text.split())
