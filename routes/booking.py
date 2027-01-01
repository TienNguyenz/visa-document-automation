"""
Trip routes: trip info extraction and the saved flight/hotel search selection.
"""
from __future__ import annotations
import logging

import json
import os
import re

from flask import Blueprint, jsonify, request

from langchain_openai import ChatOpenAI

from core.helpers import cache_dir as get_cache_dir

import database as db
from booking.ai_agent import (
    DEFAULT_TRIP_INFO,
    extract_trip_info,
)
from routes.booking_helpers import get_vision_model

booking_bp = Blueprint("booking", __name__)


# Use shared helpers
_get_vision_model = get_vision_model


@booking_bp.get("/api/booking/selection")
def get_booking_selection():
    """Return the real flight/hotel search results the user picked for a project."""
    project_id = request.args.get("project_id", type=int)
    saved = db.get_latest_booking(project_id) if project_id else None
    data = saved["booking_data"] if saved else {}
    return jsonify({"flights": data.get("flights", []), "hotels": data.get("hotels", [])})


@booking_bp.post("/api/booking/selection")
def save_booking_selection():
    """Save picked search results as plain JSON. Only the lists that are sent get replaced."""
    payload = request.get_json(force=True) or {}
    project_id = payload.get("project_id")
    if not project_id:
        return jsonify({"error": "project_id required"}), 400

    saved = db.get_latest_booking(int(project_id))
    data = saved["booking_data"] if saved else {}
    selection = {"flights": data.get("flights", []), "hotels": data.get("hotels", [])}
    for key in selection:
        if key in payload:
            if not isinstance(payload[key], list):
                return jsonify({"error": f"{key} must be a list"}), 400
            selection[key] = payload[key]

    db.save_booking(int(project_id), selection)
    return jsonify({"status": "success", **selection})


@booking_bp.get("/api/booking/filtered-files")
def booking_filtered_files():
    """List files in input dir, categorized by trip-info prefix."""
    input_dir = request.args.get("input_dir", "input")
    project_id = request.args.get("project_id", type=int)
    guest_names_param = request.args.get("guest_names", "")

    if not os.path.isdir(input_dir):
        return jsonify({"files": [], "matched": [], "other": []})

    # Get guest names for filtering (from param or DB)
    guest_names = [n.strip() for n in guest_names_param.split(",") if n.strip()] if guest_names_param else []
    if not guest_names and project_id:
        saved_ti = db.get_latest_trip_info(project_id)
        if saved_ti and saved_ti.get("data", {}).get("guest_names"):
            guest_names = saved_ti["data"]["guest_names"]

    def _filename_matches_guests(fname, names):
        if not names:
            return True  # No filter = show all
        normalized_fname = re.sub(r'[\s\-_]+', ' ', os.path.splitext(fname)[0].upper()).strip()
        for name in names:
            normalized_name = re.sub(r'[\s\-_]+', ' ', name.upper()).strip()
            if not normalized_name:
                continue
            name_parts = [p for p in normalized_name.split() if len(p) > 1]
            if len(name_parts) >= 2 and all(part in normalized_fname for part in name_parts):
                return True
        return False

    PREFIXES = {
        "OVERVIEW": "🌍 Tổng quan",
        "TONG QUAN": "🌍 Tổng quan",
        "PERSONAL": "👤 Hồ sơ cá nhân",
        "HO SO CA NHAN": "👤 Hồ sơ cá nhân",
        "PURPOSE": "🎯 Mục đích",
        "MUC DICH CHUYEN DI": "🎯 Mục đích",
    }
    matched = []
    other = []
    for root, _, filenames in os.walk(input_dir):
        for fname in sorted(filenames):
            # Filter by guest names if available
            if guest_names and not _filename_matches_guests(fname, guest_names):
                continue

            stem = os.path.splitext(fname)[0]
            normalized = re.sub(r"[\s\-_]+", " ", stem.upper()).strip()
            rel = os.path.relpath(os.path.join(root, fname), input_dir).replace("\\", "/")
            found_prefix = None
            found_label = None
            for prefix, label in PREFIXES.items():
                if normalized.startswith(prefix):
                    found_prefix = prefix
                    found_label = label
                    break
            if found_prefix:
                matched.append({"filename": fname, "path": rel, "prefix": found_prefix, "label": found_label})
            else:
                other.append({"filename": fname, "path": rel})

    return jsonify({"matched": matched, "other": other, "total": len(matched) + len(other)})


@booking_bp.post("/api/booking/extract_trip")
def extract_trip():
    """Extract trip information from input files."""
    payload = request.get_json(force=True) or {}
    input_dir = payload.get("input_dir", "input")
    model = payload.get("model") or _get_vision_model()  # reads input files (may contain images)
    project_id = payload.get("project_id")
    # Get saved guest names to filter input files by project
    saved_guest_names = payload.get("guest_names") or []
    if not saved_guest_names and project_id:
        saved_ti = db.get_latest_trip_info(int(project_id))
        if saved_ti and saved_ti.get("data", {}).get("guest_names"):
            saved_guest_names = saved_ti["data"]["guest_names"]

    llm = ChatOpenAI(model=model, temperature=0)

    try:
        trip_info = extract_trip_info(llm, input_dir, guest_names=saved_guest_names)
    except Exception as e:
        logging.exception("[Safe Log] Unhandled exception in booking.py: %s", e)
        return jsonify({"error": str(e)}), 500

    if not isinstance(trip_info, dict):
        trip_info = dict(DEFAULT_TRIP_INFO)

    # Cache trip info to file
    cache_dir = get_cache_dir(os.path.join("output", "letter.txt"))
    os.makedirs(cache_dir, exist_ok=True)
    with open(os.path.join(cache_dir, "booking_trip_info.json"), "w", encoding="utf-8") as f:
        json.dump(trip_info, f, ensure_ascii=False, indent=2)

    # Save to DB
    if project_id:
        db.save_trip_info(int(project_id), trip_info)
        # Update input hash
        input_hash = db.compute_input_hash(input_dir)
        db.update_project(int(project_id), input_hash=input_hash)

    return jsonify({"status": "success", "trip_info": trip_info})


@booking_bp.get("/api/booking/trip/latest")
def get_booking_trip_latest():
    """Load cached trip info for editing in frontend."""
    project_id = request.args.get("project_id", type=int)
    if project_id:
        ti = db.get_latest_trip_info(project_id)
        data = ti["data"] if ti else dict(DEFAULT_TRIP_INFO)
        return jsonify({"trip_info": data})
    cache_dir = get_cache_dir(os.path.join("output", "letter.txt"))
    trip_path = os.path.join(cache_dir, "booking_trip_info.json")
    if not os.path.exists(trip_path):
        return jsonify({"trip_info": dict(DEFAULT_TRIP_INFO)})
    with open(trip_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    merged = dict(DEFAULT_TRIP_INFO)
    if isinstance(data, dict):
        merged.update(data)
    return jsonify({"trip_info": merged})


@booking_bp.post("/api/itinerary/extract_from_html")
def extract_trip_from_html():
    """Extract trip info (guests, dates, purpose) from uploaded HTML content."""
    payload = request.get_json(force=True) or {}
    flight_html = payload.get("flight_html", "")
    hotel_htmls = payload.get("hotel_htmls", [])

    from routes.booking_itinerary_parser import parse_trip_from_html
    trip_info = parse_trip_from_html(flight_html, hotel_htmls)
    
    return jsonify({
        "trip_info": trip_info
    })


@booking_bp.post("/api/itinerary/extract_from_text")
def extract_trip_from_text():
    """Extract trip info (guests, dates, purpose) from plain text (e.g. PDF-extracted text)."""
    payload = request.get_json(force=True) or {}
    all_text = payload.get("text", "")

    from routes.booking_itinerary_parser import parse_trip_from_text
    trip_info = parse_trip_from_text(all_text)

    return jsonify({
        "trip_info": trip_info
    })

@booking_bp.post("/api/booking/trip/save")
def save_booking_trip():
    """Save edited trip info from frontend."""
    payload = request.get_json(force=True) or {}
    trip_info = payload.get("trip_info") or {}
    project_id = payload.get("project_id")
    if not isinstance(trip_info, dict):
        return jsonify({"error": "invalid_trip_info"}), 400

    merged = dict(DEFAULT_TRIP_INFO)
    merged.update(trip_info)

    # Save to file cache
    cache_dir = get_cache_dir(os.path.join("output", "letter.txt"))
    os.makedirs(cache_dir, exist_ok=True)
    with open(os.path.join(cache_dir, "booking_trip_info.json"), "w", encoding="utf-8") as f:
        json.dump(merged, f, ensure_ascii=False, indent=2)

    # Save to DB
    if project_id:
        db.save_trip_info(int(project_id), merged)

    return jsonify({"status": "success", "trip_info": merged})
