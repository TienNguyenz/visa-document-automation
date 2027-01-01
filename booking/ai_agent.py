"""
Trip Info Agent Module
Uses AI to extract trip information from input files.
"""

import json
import logging
import os
import re
import unicodedata
from datetime import datetime
from typing import Any, Dict, List

from langchain_core.messages import HumanMessage, SystemMessage

from core.file_utils import read_docx, read_pdf, read_text_file


# ==================== PROMPTS ====================

TRIP_EXTRACTOR_PROMPT = """Bạn là chuyên viên xử lý hồ sơ visa. Nhiệm vụ: đọc file THÔNG TIN CHUYẾN ĐI và trích xuất CHÍNH XÁC thông tin chuyến đi.

Quy tắc BẮT BUỘC:
- Chỉ dùng thông tin CÓ trong tài liệu, KHÔNG suy đoán
- Tên người phải viết HOA theo hộ chiếu  
- Ngày tháng format: YYYY-MM-DD
- Nếu không có thông tin thì để chuỗi rỗng

Trích xuất các trường sau:

1. guest_names: Danh sách TẤT CẢ người đi (người nộp hồ sơ + người đi cùng)
   - Ưu tiên tên TIẾNG ANH / viết HOA theo hộ chiếu
   - Người nộp hồ sơ chính đặt đầu tiên

2. destination_country: Nước đến (tiếng Anh, VD: "Australia")

3. cities_to_visit: Danh sách thành phố sẽ đến
   - Nếu không ghi rõ, để mảng rỗng

4. city_stays: Danh sách số đêm theo từng thành phố (nếu có)
   - Ví dụ từ "Toronto (4), Niagara (2), Vancouver (4)" thì trả về:
     [
       {{"city":"Toronto","nights":4}},
       {{"city":"Niagara","nights":2}},
       {{"city":"Vancouver","nights":4}}
     ]
   - Nếu không có số đêm theo từng thành phố thì để mảng rỗng

5. travel_start_date: Ngày bắt đầu chuyến đi (YYYY-MM-DD)

6. travel_end_date: Ngày kết thúc chuyến đi (YYYY-MM-DD)

7. num_nights: Tổng số đêm ở (tính từ ngày đến - ngày về, trừ đêm bay)

8. origin_city: Điểm xuất phát (có thể là thành phố hoặc quốc gia)

9. origin_airport: Mã sân bay xuất phát
   - Chọn mã IATA phù hợp với điểm xuất phát đã nêu
   - Nếu điểm xuất phát là quốc gia, chọn sân bay quốc tế lớn hợp lý nhất

10. return_point: Điểm về (có thể là thành phố hoặc quốc gia), nếu có

11. destination_airport_hint: Mã sân bay gợi ý tại điểm đến đầu tiên (nếu suy luận được)

12. return_airport_hint: Mã sân bay gợi ý cho điểm về (nếu suy luận được)

13. travel_purpose: Mục đích (Tourism / Business / Visit Family / Study...)

14. traveler_profile: Mô tả ngắn profile người đi (nghề nghiệp, tình trạng tài chính)

15. additional_info: Thông tin bổ sung do khách cung cấp (tên khách sạn mong muốn, địa chỉ, khu vực ưu tiên, yêu cầu phòng...)
    - Nếu không có thì để chuỗi rỗng

Trả về JSON hợp lệ, KHÔNG thêm chữ ngoài JSON:
{{
  "guest_names": [],
  "destination_country": "",
  "cities_to_visit": [],
  "city_stays": [],
  "travel_start_date": "",
  "travel_end_date": "",
  "num_nights": 0,
  "origin_city": "",
  "origin_airport": "",
  "return_point": "",
  "destination_airport_hint": "",
  "return_airport_hint": "",
  "travel_purpose": "",
  "traveler_profile": "",
  "additional_info": ""
}}

DỮ LIỆU:
{text}
"""


# ==================== HELPER FUNCTIONS ====================

AIRPORT_BY_CITY = {
    "hanoi": "HAN",
    "ho chi minh": "SGN",
    "da nang": "DAD",
    "sydney": "SYD",
    "melbourne": "MEL",
    "brisbane": "BNE",
    "perth": "PER",
    "toronto": "YYZ",
    "niagara": "YYZ",
    "vancouver": "YVR",
    "montreal": "YUL",
    "calgary": "YYC",
    "new york": "JFK",
    "los angeles": "LAX",
    "san francisco": "SFO",
    "london": "LHR",
    "paris": "CDG",
    "singapore": "SIN",
    "bangkok": "BKK",
    "tokyo": "NRT",
    "osaka": "KIX",
    "seoul": "ICN",
    "auckland": "AKL",
}

AIRPORT_BY_COUNTRY = {
    "vietnam": "HAN",
    "australia": "SYD",
    "canada": "YYZ",
    "united states": "JFK",
    "usa": "JFK",
    "united kingdom": "LHR",
    "uk": "LHR",
    "france": "CDG",
    "singapore": "SIN",
    "thailand": "BKK",
    "japan": "NRT",
    "south korea": "ICN",
    "new zealand": "AKL",
}

TRIP_FILE_PREFIXES = [
    # English (primary)
    "OVERVIEW",
    "PERSONAL",
    "PURPOSE",
    # Vietnamese (backward compatible)
    "TONG QUAN",
    "HO SO CA NHAN",
    "MUC DICH CHUYEN DI",
]

DEFAULT_TRIP_INFO: Dict[str, Any] = {
    "guest_names": [],
    "destination_country": "",
    "cities_to_visit": [],
    "city_stays": [],
    "travel_start_date": "",
    "travel_end_date": "",
    "num_nights": 0,
    "origin_city": "",
    "origin_airport": "",
    "return_point": "",
    "destination_airport_hint": "",
    "return_airport_hint": "",
    "travel_purpose": "",
    "traveler_profile": "",
    "additional_info": "",
}


def _normalize_key(text: str) -> str:
    if not text:
        return ""
    text = unicodedata.normalize("NFD", text)
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    text = text.lower()
    text = re.sub(r"[^a-z0-9]+", " ", text).strip()
    return text


def _is_trip_info_filename(filename: str) -> bool:
    stem = os.path.splitext(filename)[0]
    normalized = re.sub(r"[\s\-_]+", " ", stem.upper()).strip()
    return any(normalized.startswith(prefix) for prefix in TRIP_FILE_PREFIXES)


def _clean_city_name(city: str) -> str:
    if not city:
        return ""
    city = re.sub(r"\s*\([^)]*\)\s*$", "", city).strip()
    return city


def _parse_city_stays(values: List[str]) -> List[Dict[str, Any]]:
    city_stays: List[Dict[str, Any]] = []
    for raw in values:
        part = (raw or "").strip()
        if not part:
            continue
        match = re.match(r"^(.*?)\s*\((\d+)\)\s*$", part)
        if match:
            city = _clean_city_name(match.group(1))
            nights = int(match.group(2))
            if city and nights > 0:
                city_stays.append({"city": city, "nights": nights})
        else:
            city = _clean_city_name(part)
            if city:
                city_stays.append({"city": city, "nights": 0})
    return city_stays


def _infer_airport_from_location(location: str, fallback: str = "") -> str:
    key = _normalize_key(location)
    if not key:
        return fallback

    for city, code in AIRPORT_BY_CITY.items():
        if city in key or key in city:
            return code
    for country, code in AIRPORT_BY_COUNTRY.items():
        if country in key or key in country:
            return code
    return fallback


def _extract_text_from_file(llm: Any, path: str) -> str:
    """Extract text from a file (PDF, DOCX, image, or text)."""
    ext = os.path.splitext(path)[1].lower()

    if ext == ".docx":
        return read_docx(path)
    elif ext == ".txt":
        return read_text_file(path)
    elif ext == ".pdf":
        return _extract_pdf_with_openai(llm, path)
    elif ext in (".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"):
        return _extract_image_with_openai(llm, path)
    else:
        return ""


def _extract_pdf_with_openai(llm: Any, path: str) -> str:
    """Extract text from PDF. Uses text extraction first, falls back to vision OCR."""
    try:
        text = read_pdf(path)
        if text and len(text.strip()) > 50:
            return text
    except Exception as e:
        logging.debug("Ignored: %s", e)

    # Fallback: render pages as images and batch into one LLM call
    try:
        import fitz  # PyMuPDF
        import base64
        doc = fitz.open(path)
        page_count = min(len(doc), 5)  # Limit to 5 pages for speed
        content_parts = [
            {"type": "text", "text": f"Trích xuất toàn bộ văn bản từ {page_count} trang PDF. Giữ nguyên format, số, ngày tháng. Tách rõ từng trang."}
        ]
        for i in range(page_count):
            pix = doc[i].get_pixmap(dpi=150)  # 150dpi is enough
            img_bytes = pix.tobytes("png")
            b64 = base64.b64encode(img_bytes).decode()
            content_parts.append(
                {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{b64}"}}
            )
        doc.close()
        resp = llm.invoke([HumanMessage(content=content_parts)])
        return resp.content
    except ImportError:
        return ""


def _extract_image_with_openai(llm: Any, path: str) -> str:
    """Extract text from image using OpenAI vision."""
    import base64
    with open(path, "rb") as f:
        img_bytes = f.read()
    b64 = base64.b64encode(img_bytes).decode()

    ext = os.path.splitext(path)[1].lower().lstrip(".")
    mime = f"image/{ext}" if ext != "jpg" else "image/jpeg"

    msg = HumanMessage(content=[
        {"type": "text", "text": "Trích xuất toàn bộ văn bản từ hình ảnh này. Giữ nguyên format, số, ngày tháng."},
        {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}},
    ])
    resp = llm.invoke([msg])
    return resp.content


def _safe_json_loads(text: str) -> dict:
    """Safely parse JSON from LLM response, handling markdown code blocks."""
    text = text.strip()
    # Remove markdown code blocks
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*\n?", "", text)
        text = re.sub(r"\n?```\s*$", "", text)
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        # Try to find JSON object in the text
        match = re.search(r"\{[\s\S]*\}", text)
        if match:
            try:
                return json.loads(match.group())
            except json.JSONDecodeError:
                pass
        return {}


# ==================== TRIP INFO EXTRACTOR ====================

def extract_trip_info(llm: Any, input_dir: str, guest_names: list = None) -> Dict[str, Any]:
    """
    Read only files prefixed with trip-info keywords and extract trip information.
    Uses parallel file reading for speed.
    If guest_names is provided, filter files to only include those
    whose filename contains at least one of the guest names.
    """
    from concurrent.futures import ThreadPoolExecutor, as_completed

    def _filename_matches_guests(fname: str, names: list) -> bool:
        """Check if filename contains at least one guest name."""
        normalized_fname = re.sub(r'[\s\-_]+', ' ', os.path.splitext(fname)[0].upper()).strip()
        for name in names:
            normalized_name = re.sub(r'[\s\-_]+', ' ', name.upper()).strip()
            if not normalized_name:
                continue
            # Check each part of the name (handle LAST_FIRST vs FIRST_LAST)
            name_parts = [p for p in normalized_name.split() if len(p) > 1]
            if len(name_parts) >= 2 and all(part in normalized_fname for part in name_parts):
                return True
        return False

    # Collect matching file paths
    file_paths = []
    for root, _, filenames in os.walk(input_dir):
        for fname in sorted(filenames):
            if _is_trip_info_filename(fname):
                # If guest_names filter is set, only include files for those guests
                if guest_names and len(guest_names) > 0:
                    if not _filename_matches_guests(fname, guest_names):
                        continue
                file_paths.append((fname, os.path.join(root, fname)))

    if not file_paths:
        return dict(DEFAULT_TRIP_INFO)

    # Extract text from all files in parallel
    all_texts = []
    def _extract(args):
        fname, path = args
        text = _extract_text_from_file(llm, path)
        return (fname, text) if text else None

    with ThreadPoolExecutor(max_workers=min(len(file_paths), 5)) as executor:
        futures = {executor.submit(_extract, fp): fp for fp in file_paths}
        for future in as_completed(futures):
            result = future.result()
            if result:
                fname, text = result
                all_texts.append(f"--- FILE: {fname} ---\n{text}")

    if not all_texts:
        return dict(DEFAULT_TRIP_INFO)

    combined_text = "\n\n".join(all_texts)

    # Call AI to extract trip info
    prompt = TRIP_EXTRACTOR_PROMPT.format(text=combined_text)
    response = llm.invoke([
        SystemMessage(content="Bạn là chuyên viên xử lý hồ sơ visa. Trả về JSON hợp lệ."),
        HumanMessage(content=prompt),
    ])

    trip_info = _safe_json_loads(response.content)
    if not isinstance(trip_info, dict):
        trip_info = {}
    # Always keep full schema so frontend can render all fields.
    merged = dict(DEFAULT_TRIP_INFO)
    merged.update(trip_info)
    trip_info = merged

    # Post-process: normalize required fields
    if not trip_info.get("guest_names"):
        trip_info["guest_names"] = []
    if isinstance(trip_info.get("guest_names"), str):
        trip_info["guest_names"] = [
            n.strip()
            for n in re.split(r"[,\n;]+", trip_info.get("guest_names", ""))
            if n.strip()
        ]

    raw_city_values: List[str] = []
    if not isinstance(trip_info.get("cities_to_visit"), list):
        raw_cities = trip_info.get("cities_to_visit", "")
        if isinstance(raw_cities, str):
            raw_city_values = [c.strip() for c in re.split(r"[,\n;]+", raw_cities) if c.strip()]
        else:
            raw_city_values = []
    else:
        raw_city_values = [str(c).strip() for c in trip_info.get("cities_to_visit", []) if str(c).strip()]

    city_stays = trip_info.get("city_stays", [])
    normalized_city_stays: List[Dict[str, Any]] = []
    if isinstance(city_stays, list):
        for item in city_stays:
            if not isinstance(item, dict):
                continue
            city = _clean_city_name(str(item.get("city", "")))
            nights_raw = item.get("nights", 0)
            try:
                nights = int(nights_raw)
            except (TypeError, ValueError):
                nights = 0
            if city:
                normalized_city_stays.append({"city": city, "nights": max(0, nights)})

    if not normalized_city_stays:
        normalized_city_stays = _parse_city_stays(raw_city_values)

    cleaned_cities = [s["city"] for s in normalized_city_stays if s.get("city")]
    if not cleaned_cities:
        cleaned_cities = [_clean_city_name(c) for c in raw_city_values if _clean_city_name(c)]
    trip_info["cities_to_visit"] = cleaned_cities
    trip_info["city_stays"] = normalized_city_stays

    # Infer airports based on origin/destination/return points when missing
    origin_point = trip_info.get("origin_city") or ""
    return_point = trip_info.get("return_point") or ""
    first_city = trip_info["cities_to_visit"][0] if trip_info.get("cities_to_visit") else ""
    last_city = trip_info["cities_to_visit"][-1] if trip_info.get("cities_to_visit") else ""
    destination_country = trip_info.get("destination_country") or ""

    trip_info["origin_airport"] = (
        (trip_info.get("origin_airport") or "").strip().upper()
        or _infer_airport_from_location(origin_point)
        or _infer_airport_from_location(return_point)
    )
    trip_info["destination_airport_hint"] = (
        (trip_info.get("destination_airport_hint") or "").strip().upper()
        or _infer_airport_from_location(first_city)
        or _infer_airport_from_location(destination_country)
    )
    trip_info["return_airport_hint"] = (
        (trip_info.get("return_airport_hint") or "").strip().upper()
        or _infer_airport_from_location(last_city)
        or _infer_airport_from_location(return_point)
        or trip_info.get("origin_airport", "")
    )

    if not trip_info.get("num_nights") and trip_info.get("travel_start_date") and trip_info.get("travel_end_date"):
        try:
            start = datetime.strptime(trip_info["travel_start_date"], "%Y-%m-%d")
            end = datetime.strptime(trip_info["travel_end_date"], "%Y-%m-%d")
            trip_info["num_nights"] = (end - start).days
        except (ValueError, TypeError):
            pass

    # If city_stays exists but nights are missing, distribute from total nights.
    total_nights = int(trip_info.get("num_nights") or 0)
    if trip_info["city_stays"]:
        known = sum(int(s.get("nights") or 0) for s in trip_info["city_stays"])
        if known == 0 and total_nights > 0:
            n = len(trip_info["city_stays"])
            base = total_nights // n
            rem = total_nights % n
            for i, stay in enumerate(trip_info["city_stays"]):
                stay["nights"] = base + (1 if i < rem else 0)

    return trip_info
