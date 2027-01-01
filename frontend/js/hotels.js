// SerpAPI Hotel Search
// Extracted from app.js

// ==================== SERPAPI HOTEL SEARCH ====================

/**
 * Parse the tripCitiesPlan textarea into structured stops.
 * Format per line: "CityName (nights) OptionalHotelHint"
 * Examples:
 *   Paris Ibis Paris Tour Eiffel Cambronne 15ème (3)
 *   Lyon Novotel Lyon Centre Part-Dieu (2)
 *   Annecy Hotel Allobroges Park Hotel (1)
 */
function parseCitiesPlan(text) {
  const lines = text.trim().split("\n").filter(l => l.trim());
  const stops = [];
  for (const line of lines) {
    const trimmed = line.trim();
    let nights = 1; // Default
    let rest = trimmed;
    const nightsMatch = trimmed.match(/\((\d+)\)/);
    if (nightsMatch) {
      nights = parseInt(nightsMatch[1]);
      rest = trimmed.replace(/\(\d+\)/, "").trim();
    }
    const words = rest.split(/\s+/);
    const city = words[0] || "";
    const hotelHint = words.length > 1 ? rest : "";
    if (city) {
      stops.push({ city, nights, hotel_hint: hotelHint });
    }
  }
  return stops;
}

async function serpSearchHotels() {
  if (!serpHotelSearchBtn) return;
  const citiesText = tripCitiesPlanEl?.value?.trim();
  const startDate = window.flightArrivalDate || tripTravelStartDateEl?.value?.trim();
  const returnDate = window.flightReturnDate || tripTravelEndDateEl?.value?.trim();

  if (!citiesText) {
    serpHotelSearchStatusEl.innerHTML = `<span style='color:#dc2626;'>❌ Vui lòng nhập thành phố ở Bước 1.</span>`;
    return;
  }
  if (!startDate) {
    serpHotelSearchStatusEl.innerHTML = `<span style='color:#dc2626;'>❌ Vui lòng nhập ngày đi ở Bước 1.</span>`;
    return;
  }

  const stops = parseCitiesPlan(citiesText);
  if (stops.length === 0) {
    serpHotelSearchStatusEl.innerHTML = `<span style='color:#dc2626;'>❌ Không parse được thành phố. Định dạng: "Paris (3)" hoặc "Lyon Novotel"</span>`;
    return;
  }

  // Tự động điều chỉnh số đêm cho phù hợp với ngày về thực tế của máy bay (nếu chỉ có 1 thành phố)
  if (stops.length === 1 && startDate && returnDate) {
    const sDate = new Date(startDate);
    const rDate = new Date(returnDate);
    if (!isNaN(sDate) && !isNaN(rDate) && rDate > sDate) {
      const calculatedNights = Math.ceil((rDate - sDate) / (1000 * 60 * 60 * 24));
      stops[0].nights = calculatedNights;
    } else if (tripNumNightsEl?.value && parseInt(tripNumNightsEl.value) > 0) {
      stops[0].nights = parseInt(tripNumNightsEl.value);
    }
  }

  serpHotelSearchBtn.disabled = true;
  serpHotelSearchBtn.textContent = "⏳ Đang tìm...";
  serpHotelSearchStatusEl.innerHTML = `<span style='color:#d97706;'>🔍 Đang tìm khách sạn cho ${stops.length} thành phố...</span>`;
  serpHotelResultsEl.innerHTML = "";
  serpHotelSaveAreaEl.style.display = "none";
  serpSelectedHotels = {};

  try {
    const payload = {
      start_date: startDate,
      stops,
      adults: parseInt(serpHotelAdultsEl?.value) || 2,
      children: parseInt(serpHotelChildrenEl?.value) || 0,
      currency: serpHotelCurrencyEl?.value || "USD",
    };

    const res = await fetch("/api/hotels/search-itinerary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      serpHotelSearchStatusEl.innerHTML = `<span style='color:#dc2626;'>❌ ${data.error}</span>`;
      return;
    }

    const allStops = data.stops || [];
    if (allStops.length === 0) {
      serpHotelSearchStatusEl.innerHTML = `<span style='color:#d97706;'>Không tìm thấy kết quả.</span>`;
      return;
    }

    // Render results for each city
    allStops.forEach((stop, idx) => {
      renderHotelStopResults(stop, idx);
    });

    const totalHotels = allStops.reduce((sum, s) => sum + (s.properties?.length || 0), 0);
    serpHotelSearchStatusEl.innerHTML = `<span style='color:#16a34a;'>✅ Tìm thấy ${totalHotels} khách sạn cho ${allStops.length} thành phố.</span>`;

  } catch (e) {
    serpHotelSearchStatusEl.innerHTML = `<span style='color:#dc2626;'>❌ ${e.message}</span>`;
  } finally {
    serpHotelSearchBtn.disabled = false;
    serpHotelSearchBtn.textContent = "🔍 Tìm khách sạn";
  }
}

function renderHotelStopResults(stop, stopIdx) {
  const container = document.createElement("div");
  container.style.cssText = "margin-bottom:16px; border:1px solid #e2e8f0; border-radius:10px; overflow:hidden;";

  const hasError = stop.error;
  const properties = stop.properties || [];

  // Header
  const header = document.createElement("div");
  header.style.cssText = "background:#f8fafc; padding:12px 16px; border-bottom:1px solid #e2e8f0; cursor:pointer; display:flex; justify-content:space-between; align-items:center;";
  header.innerHTML = `
    <div>
      <strong style="font-size:1.05em;">🏨 ${stop.city}</strong>
      <span style="color:#64748b; font-size:0.85em; margin-left:8px;">
        ${stop.nights} đêm · ${stop.check_in} → ${stop.check_out}
      </span>
      ${stop.hotel_hint ? `<span style="color:#4f46e5; font-size:0.8em; margin-left:6px;">🔍 "${stop.hotel_hint}"</span>` : ""}
    </div>
    <span style="font-size:0.85em; color:#64748b;">${properties.length} kết quả ▼</span>
  `;

  const body = document.createElement("div");
  body.style.cssText = "padding:8px; max-height:400px; overflow-y:auto;";

  header.addEventListener("click", () => {
    body.style.display = body.style.display === "none" ? "block" : "none";
  });

  if (hasError) {
    body.innerHTML = `<div style="color:#dc2626; padding:8px;">❌ Lỗi: ${stop.error}</div>`;
  } else if (properties.length === 0) {
    body.innerHTML = `<div style="color:#d97706; padding:8px;">Không tìm thấy khách sạn nào.</div>`;
  } else {
    properties.forEach((prop, propIdx) => {
      const card = document.createElement("div");
      const isSelected = serpSelectedHotels[stopIdx]?.name === prop.name;
      card.style.cssText = `display:flex; gap:12px; padding:10px; margin:6px 0; border:2px solid ${isSelected ? "#4f46e5" : "#e2e8f0"}; border-radius:8px; cursor:pointer; transition:all 0.2s; background:${isSelected ? "#eef2ff" : "#fff"};`;
      card.addEventListener("mouseenter", () => { if (!isSelected) card.style.borderColor = "#a5b4fc"; });
      card.addEventListener("mouseleave", () => { if (!isSelected) card.style.borderColor = "#e2e8f0"; });

      // Thumbnail
      const imgSrc = prop.images?.[0]?.thumbnail || prop.images?.[0]?.original_image || "";
      const imgHtml = imgSrc
        ? `<img src="${imgSrc}" style="width:100px; height:75px; object-fit:cover; border-radius:6px; flex-shrink:0;" onerror="this.style.display='none'" />`
        : `<div style="width:100px; height:75px; background:#f1f5f9; border-radius:6px; display:flex; align-items:center; justify-content:center; flex-shrink:0; color:#94a3b8;">🏨</div>`;

      // Rating stars
      const rating = prop.overall_rating || prop.rating || 0;
      const reviews = prop.reviews || 0;
      const ratingHtml = rating ? `⭐ ${rating}${reviews ? ` (${reviews})` : ""}` : "";

      // Price
      const price = prop.rate_per_night?.lowest || prop.price || prop.extracted_price || "";
      const totalPrice = prop.total_rate?.lowest || "";

      // Hotel class (can be number or string like "4-star tourist hotel")
      const hcRaw = prop.hotel_class || 0;
      const hcNum = typeof hcRaw === "number" ? hcRaw : parseInt(String(hcRaw).replace(/\D/g, "") || "0");
      const hotelClass = hcNum > 0 ? "⭐".repeat(Math.min(hcNum, 5)) : "";

      card.innerHTML = `
        ${imgHtml}
        <div style="flex:1; min-width:0;">
          <div style="font-weight:600; font-size:0.95em; margin-bottom:2px;">${prop.name || "Unknown Hotel"}</div>
          <div style="font-size:0.8em; color:#64748b; margin-bottom:3px;">${hotelClass} ${prop.type || "Hotel"}</div>
          <div style="font-size:0.8em; color:#64748b;">${ratingHtml}</div>
          ${prop.amenities ? `<div style="font-size:0.75em; color:#94a3b8; margin-top:2px;">${(prop.amenities || []).slice(0, 4).join(" · ")}</div>` : ""}
        </div>
        <div style="text-align:right; flex-shrink:0;">
          ${price ? `<div style="font-weight:700; color:#16a34a; font-size:1.05em;">${price}</div>` : ""}
          ${price ? `<div style="font-size:0.75em; color:#94a3b8;">/đêm</div>` : ""}
          ${totalPrice ? `<div style="font-size:0.8em; color:#475569; margin-top:2px;">Tổng: ${totalPrice}</div>` : ""}
          ${isSelected ? `<div style="color:#4f46e5; font-weight:600; font-size:0.85em; margin-top:4px;">✅ Đã chọn</div>` : ""}
        </div>
      `;

      card.addEventListener("click", () => {
        serpSelectedHotels[stopIdx] = { ...prop, _stop: stop };
        // Update visual feedback in-place (no re-render!)
        body.querySelectorAll("div").forEach(c => {
          if (c.style.borderRadius === "8px") {
            c.style.borderColor = "#e2e8f0";
            c.style.background = "#fff";
            // Remove old "Đã chọn" badges
            const badge = c.querySelector(".hotel-selected-badge");
            if (badge) badge.remove();
          }
        });
        card.style.borderColor = "#4f46e5";
        card.style.background = "#eef2ff";
        // Add selected badge
        const rightDiv = card.querySelector("div[style*='text-align:right']");
        if (rightDiv && !rightDiv.querySelector(".hotel-selected-badge")) {
          const badge = document.createElement("div");
          badge.className = "hotel-selected-badge";
          badge.style.cssText = "color:#4f46e5; font-weight:600; font-size:0.85em; margin-top:4px;";
          badge.textContent = "✅ Đã chọn";
          rightDiv.appendChild(badge);
        }
        // Show save button if at least one hotel selected
        serpHotelSaveAreaEl.style.display = "block";
        // Show selection summary
        const selectedCount = Object.keys(serpSelectedHotels).length;
        serpHotelSaveStatusEl.innerHTML = `<span style='color:#4f46e5;'>🏨 Đã chọn ${selectedCount} khách sạn. Bấm "Lưu" để dùng cho lịch trình.</span>`;
      });

      body.appendChild(card);
    });
  }

  container.appendChild(header);
  container.appendChild(body);
  serpHotelResultsEl.appendChild(container);
}

async function serpSaveHotelSelection() {
  const hotels = Object.values(serpSelectedHotels).map((hotel) => ({
    name: hotel.name || "",
    address: hotel.address || "",
    city: hotel._stop?.city || "",
    check_in: hotel._stop?.check_in || "",
    check_out: hotel._stop?.check_out || "",
    nights: hotel._stop?.nights || 1,
    price_per_night: hotel.rate_per_night?.lowest || "",
    total_price: hotel.total_rate?.lowest || "",
  }));
  if (hotels.length === 0) {
    alert("Vui lòng chọn ít nhất 1 khách sạn.");
    return;
  }

  serpHotelSaveBtn.disabled = true;
  await saveSelection({ hotels }, serpHotelSaveStatusEl);
  serpHotelSaveBtn.disabled = false;
}

// Event listeners for hotel search
if (serpHotelSearchBtn) serpHotelSearchBtn.addEventListener("click", serpSearchHotels);
if (serpHotelSaveBtn) serpHotelSaveBtn.addEventListener("click", serpSaveHotelSelection);

// ─── Auto-load saved output files on page init (persist after F5) ───
(async function loadSavedOutputs() {
  try {
    const _t = Date.now(); // cache-buster
    const res = await fetch(`/api/output-files?_t=${_t}`);
    if (!res.ok) return;
    const files = await res.json();

    // Load itinerary
    if (files.itinerary && itineraryResultEl) {
      const itinRes = await fetch(`/api/output/itinerary.html?_t=${_t}`);
      if (itinRes.ok) {
        itineraryResultEl.srcdoc = await itinRes.text();
      }
    }

    // Sync combined previews (Kết quả tab) after loading
    syncCombinedPreviews();
  } catch (e) {
  }
})();

