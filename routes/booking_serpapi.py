"""
SerpAPI-based booking routes: flights search, hotels search.
"""
from __future__ import annotations
import logging

from datetime import datetime, timedelta

from flask import Blueprint, jsonify, request


from routes.booking_helpers import get_serpapi_key

booking_serpapi_bp = Blueprint("booking_serpapi", __name__)


# ---------------------------------------------------------------------------
# SerpAPI: Flight search
# ---------------------------------------------------------------------------

@booking_serpapi_bp.post("/api/flights/search")
def search_flights():
    """Search flights using SerpAPI Google Flights engine."""
    try:
        from serpapi import GoogleSearch
    except ImportError:
        return jsonify({"error": "google-search-results package not installed. Run: pip install google-search-results"}), 500

    payload = request.get_json(force=True) or {}
    flight_type = str(payload.get("type", 2))
    departure_id = payload.get("departure_id", "")
    arrival_id = payload.get("arrival_id", "")
    outbound_date = payload.get("outbound_date", "")

    if flight_type != "3":
        if not departure_id or not outbound_date:
            return jsonify({"error": "departure_id and outbound_date are required"}), 400
        if not arrival_id:
            return jsonify({"error": "arrival_id is required"}), 400

    params = {
        "engine": "google_flights",
        "hl": payload.get("hl", "en"),
        "gl": payload.get("gl", "vn"),
        "type": flight_type,
        "adults": int(payload.get("adults", 1)),
        "currency": payload.get("currency", "VND"),
        "api_key": get_serpapi_key(),
    }

    # Multi-city uses only multi_city_json; standard uses departure_id/arrival_id/outbound_date
    if flight_type == "3":
        if payload.get("multi_city_json"):
            params["multi_city_json"] = payload["multi_city_json"]
        else:
            return jsonify({"error": "multi_city_json is required for multi-city searches"}), 400
    else:
        params["departure_id"] = departure_id
        params["arrival_id"] = arrival_id
        params["outbound_date"] = outbound_date
        if payload.get("return_date"):
            params["return_date"] = payload["return_date"]

    if payload.get("children"):
        params["children"] = int(payload["children"])
    if payload.get("departure_token"):
        params["departure_token"] = payload["departure_token"]

    # Debug log
    debug_params = {k: v for k, v in params.items() if k != "api_key"}
    print(f"[FLIGHTS] SerpAPI params: {debug_params}")

    try:
        search = GoogleSearch(params)
        results = search.get_dict()
    except Exception as e:
        logging.exception("[Safe Log] Unhandled exception in booking_serpapi.py: %s", e)
        return jsonify({"error": f"SerpAPI error: {str(e)}"}), 500

    best = results.get("best_flights", [])
    other = results.get("other_flights", [])
    print(f"[FLIGHTS] Results: {len(best)} best, {len(other)} other flights")
    if not best and not other:
        print(f"[FLIGHTS] SerpAPI raw keys: {list(results.keys())}")
        if "error" in results:
            print(f"[FLIGHTS] SerpAPI error: {results['error']}")

    return jsonify({
        "best_flights": best,
        "other_flights": other,
        "search_parameters": results.get("search_parameters", {}),
    })


# ---------------------------------------------------------------------------
# SerpAPI: Hotel search (itinerary-based multi-city)
# ---------------------------------------------------------------------------

@booking_serpapi_bp.post("/api/hotels/search-itinerary")
def search_hotels_itinerary():
    """Search hotels for an entire itinerary using SerpAPI Google Hotels engine."""
    try:
        from serpapi import GoogleSearch
    except ImportError:
        return jsonify({"error": "google-search-results package not installed. Run: pip install google-search-results"}), 500

    payload = request.get_json(force=True) or {}
    start_date = payload.get("start_date", "")
    stops = payload.get("stops", [])
    adults = int(payload.get("adults", 2))
    children = int(payload.get("children", 0))
    currency = payload.get("currency", "USD")

    if not start_date or not stops:
        return jsonify({"error": "start_date and stops are required"}), 400

    # Calculate check-in/check-out for each stop
    try:
        current_date = datetime.strptime(start_date, "%Y-%m-%d")
    except ValueError:
        return jsonify({"error": f"Invalid start_date format: {start_date}. Use YYYY-MM-DD"}), 400

    enriched_stops = []
    for stop in stops:
        city = stop.get("city", "").strip()
        nights = int(stop.get("nights", 1))
        hotel_hint = stop.get("hotel_hint", "").strip()
        if not city:
            continue
        check_in = current_date.strftime("%Y-%m-%d")
        current_date += timedelta(days=nights)
        check_out = current_date.strftime("%Y-%m-%d")
        enriched_stops.append({
            "city": city,
            "nights": nights,
            "hotel_hint": hotel_hint,
            "check_in": check_in,
            "check_out": check_out,
        })

    if not enriched_stops:
        return jsonify({"error": "No valid stops found"}), 400

    api_key = get_serpapi_key()

    def _search_one_stop(stop_info):
        """Search hotels for a single city stop."""
        q = stop_info["hotel_hint"] if stop_info["hotel_hint"] else f"Hotels in {stop_info['city']}"
        params = {
            "engine": "google_hotels",
            "q": q,
            "check_in_date": stop_info["check_in"],
            "check_out_date": stop_info["check_out"],
            "adults": adults,
            "currency": currency,
            "hl": "en",
            "gl": "us",
            "api_key": api_key,
        }
        if children > 0:
            params["children"] = children

        try:
            print(f"[HOTEL-SEARCH] 🔍 Searching: {q} ({stop_info['check_in']} → {stop_info['check_out']})")
            search = GoogleSearch(params)
            results = search.get_dict()
            properties = results.get("properties", [])
            print(f"[HOTEL-SEARCH] ✅ {stop_info['city']}: {len(properties)} hotels found")
            return {
                "city": stop_info["city"],
                "nights": stop_info["nights"],
                "hotel_hint": stop_info["hotel_hint"],
                "check_in": stop_info["check_in"],
                "check_out": stop_info["check_out"],
                "properties": properties[:10],  # Top 10 results per city
            }
        except Exception as e:
            logging.exception("[Safe Log] Unhandled exception in booking_serpapi.py: %s", e)
            print(f"[HOTEL-SEARCH] ❌ {stop_info['city']}: {e}")
            return {
                "city": stop_info["city"],
                "nights": stop_info["nights"],
                "hotel_hint": stop_info["hotel_hint"],
                "check_in": stop_info["check_in"],
                "check_out": stop_info["check_out"],
                "properties": [],
                "error": str(e),
            }

    # Search all stops in parallel (max 4 concurrent)
    from concurrent.futures import ThreadPoolExecutor, as_completed
    print(f"[HOTEL-SEARCH] 🚀 Searching {len(enriched_stops)} cities in parallel")
    results_list = []
    with ThreadPoolExecutor(max_workers=min(4, len(enriched_stops))) as executor:
        future_map = {executor.submit(_search_one_stop, s): i for i, s in enumerate(enriched_stops)}
        for future in as_completed(future_map):
            results_list.append((future_map[future], future.result()))

    # Sort by original order
    results_list.sort(key=lambda x: x[0])
    ordered_results = [r[1] for r in results_list]

    return jsonify({"stops": ordered_results})
