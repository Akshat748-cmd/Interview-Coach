"""JD extraction tests (PDF / DOCX / TXT) with in-memory generated fixtures."""

import io
import zipfile

import docx


def _make_docx_bytes(text: str) -> bytes:
    buf = io.BytesIO()
    d = docx.Document()
    d.add_paragraph(text)
    d.save(buf)
    return buf.getvalue()


def _make_pdf_bytes(text: str | None) -> bytes:
    """Build a minimal valid 1-page PDF (with or without selectable text)."""
    stream = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode() if text else b""
    objs = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        (
            b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj\n"
        ),
        b"4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
        (f"5 0 obj << /Length {len(stream)} >> stream\n".encode() + stream + b"\nendstream endobj\n"),
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objs:
        offsets.append(len(out))
        out.extend(obj)
    xref_pos = len(out)
    out.extend(f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode())
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode())
    out.extend(f"trailer << /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode())
    return bytes(out)


async def test_extract_txt(client):
    text = "Hiring a Backend Engineer with Python FastAPI PostgreSQL Redis and Docker skills."
    r = await client.post(
        "/jobs/extract",
        files={"file": ("jd.txt", text.encode("utf-8"), "text/plain")},
    )
    assert r.status_code == 200
    assert r.json()["text"] == text
    assert r.json()["words"] == len(text.split())


async def test_extract_docx(client):
    text = "Looking for a Senior Python Engineer with FastAPI and AWS experience."
    payload = _make_docx_bytes(text)
    r = await client.post(
        "/jobs/extract",
        files={
            "file": (
                "jd.docx",
                payload,
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert r.status_code == 200
    assert "Senior Python Engineer" in r.json()["text"]
    assert r.json()["words"] >= 10


async def test_extract_pdf(client):
    payload = _make_pdf_bytes("Hiring Backend Engineer with Python and PostgreSQL skills")
    r = await client.post(
        "/jobs/extract",
        files={"file": ("jd.pdf", payload, "application/pdf")},
    )
    assert r.status_code == 200
    assert "Backend Engineer" in r.json()["text"]
    assert r.json()["words"] >= 5


async def test_extract_scanned_pdf_without_text_returns_422(client):
    payload = _make_pdf_bytes(None)
    r = await client.post(
        "/jobs/extract",
        files={"file": ("scan.pdf", payload, "application/pdf")},
    )
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "no_text_found"
    assert "selectable text" in r.json()["error"]["message"].lower()


async def test_extract_corrupt_pdf_or_docx_returns_400(client):
    r_pdf = await client.post(
        "/jobs/extract",
        files={"file": ("bad.pdf", b"%PDF-1.4\ncorrupt-bytes", "application/pdf")},
    )
    assert r_pdf.status_code == 400
    assert r_pdf.json()["error"]["code"] == "unreadable_file"

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("word/document.xml", "<broken")
    r_docx = await client.post(
        "/jobs/extract",
        files={
            "file": (
                "bad.docx",
                buf.getvalue(),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert r_docx.status_code == 400
    assert r_docx.json()["error"]["code"] == "unreadable_file"


async def test_extract_checks_magic_bytes_and_rejects_wrong_type(client):
    # PNG masquerading as .txt or .pdf must be rejected with 415
    png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
    r = await client.post(
        "/jobs/extract",
        files={"file": ("fake.txt", png, "text/plain")},
    )
    assert r.status_code == 415

    # Arbitrary zip masquerading as .docx must be rejected with 415
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("hello.txt", "hi")
    r2 = await client.post(
        "/jobs/extract",
        files={"file": ("fake.docx", buf.getvalue(), "application/zip")},
    )
    assert r2.status_code == 415


async def test_extract_over_5mb_returns_413(client):
    big = b"a " * (3 * 1024 * 1024)  # 6 MB
    r = await client.post(
        "/jobs/extract",
        files={"file": ("big.txt", big, "text/plain")},
    )
    assert r.status_code == 413
