// Trip Info + Saved Selection Functions
// Extracted from app.js

// ==================== SAVED SELECTION ====================

// Plain list of the real search results the user picked (not a booking document)
function renderSavedSelection(data) {
  if (!savedSelectionEl) return;
  const flights = (data.flights || []).flatMap((option) =>
    (option.flights || []).map((leg) => {
      const dep = leg.departure_airport || {};
      const arr = leg.arrival_airport || {};
      return `✈️ ${leg.airline || ""} ${leg.flight_number || ""}: ${dep.id || "?"} ${dep.time || ""} → ${arr.id || "?"} ${arr.time || ""}`;
    })
  );
  const hotels = (data.hotels || []).map(
    (h) => `🏨 ${h.name || ""} (${h.city || ""}): ${h.check_in || ""} → ${h.check_out || ""}`
  );
  const lines = [...flights, ...hotels];
  savedSelectionEl.innerHTML = lines.length
    ? `<ul>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>`
    : "Chưa lưu lựa chọn nào.";
}

async function loadSavedSelection() {
  const pid = getProjectId();
  if (!pid) {
    renderSavedSelection({});
    return;
  }
  try {
    const res = await fetch(`/api/booking/selection?project_id=${pid}`);
    renderSavedSelection(await res.json());
  } catch (error) {
    console.error("Error loading selection:", error);
  }
}

// part: { flights: [...] } or { hotels: [...] }
async function saveSelection(part, statusEl) {
  const pid = getProjectId();
  if (!pid) {
    statusEl.innerHTML = "<span style='color:#dc2626;'>❌ Vui lòng chọn hồ sơ trước khi lưu.</span>";
    return;
  }
  try {
    const res = await fetch("/api/booking/selection", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project_id: pid, ...part }),
    });
    const data = await res.json();
    if (!res.ok) {
      statusEl.innerHTML = `<span style='color:#dc2626;'>❌ ${data.error}</span>`;
      return;
    }
    renderSavedSelection(data);
    checkDbBookingStatus();
    statusEl.innerHTML = "<span style='color:#16a34a;'>✅ Đã lưu lựa chọn.</span>";
  } catch (e) {
    statusEl.innerHTML = `<span style='color:#dc2626;'>❌ ${e.message}</span>`;
  }
}

// ==================== TRIP INFO FUNCTIONS ====================

function normalizeTripInfo(info) {
  return { ...DEFAULT_TRIP_INFO, ...(info || {}) };
}

function setTripInfoForm(info) {
  const merged = normalizeTripInfo(info);
  tripGuestNamesEl.value = (merged.guest_names || []).join("\n");
  tripDestinationCountryEl.value = merged.destination_country || "";
  const cityStays = Array.isArray(merged.city_stays) ? merged.city_stays : [];
  if (cityStays.length > 0) {
    tripCitiesPlanEl.value = cityStays
      .map((item) =>
        item && item.city
          ? item.nights && Number(item.nights) > 0
            ? `${item.city} ${item.nights}`
            : `${item.city}`
          : ""
      )
      .filter(Boolean)
      .join("\n");
  } else {
    tripCitiesPlanEl.value = (merged.cities_to_visit || []).join("\n");
  }
  tripTravelStartDateEl.value = merged.travel_start_date || "";
  tripTravelEndDateEl.value = merged.travel_end_date || "";
  tripNumNightsEl.value = Number(merged.num_nights || 0);
  if (tripOriginCityEl) tripOriginCityEl.value = merged.origin_city || "";
  if (tripOriginAirportEl) tripOriginAirportEl.value = merged.origin_airport || "";
  if (tripReturnPointEl) tripReturnPointEl.value = merged.return_point || "";
  if (tripDestinationAirportHintEl) tripDestinationAirportHintEl.value = merged.destination_airport_hint || "";
  if (tripReturnAirportHintEl) tripReturnAirportHintEl.value = merged.return_airport_hint || "";
  if (tripTravelPurposeEl) tripTravelPurposeEl.value = merged.travel_purpose || "";
  if (tripTravelerProfileEl) tripTravelerProfileEl.value = merged.traveler_profile || "";
  if (tripAdditionalInfoEl) tripAdditionalInfoEl.value = merged.additional_info || "";

  prefillSerpPassengerInfo();
  if (serpDepartureIdEl && !serpDepartureIdEl.value && merged.origin_airport) {
    serpDepartureIdEl.value = merged.origin_airport.toUpperCase();
  }
  if (serpArrivalIdEl && !serpArrivalIdEl.value && merged.destination_airport_hint) {
    serpArrivalIdEl.value = merged.destination_airport_hint.toUpperCase();
  }
  if (serpOutboundDateEl && !serpOutboundDateEl.value && merged.travel_start_date) {
    serpOutboundDateEl.value = merged.travel_start_date;
  }
  if (serpReturnDateEl && !serpReturnDateEl.value && merged.travel_end_date) {
    serpReturnDateEl.value = merged.travel_end_date;
  }
}

function getTripInfoFromForm() {
  const guest_names = tripGuestNamesEl.value
    .split(/\r?\n|,/)
    .map((s) => s.trim())
    .filter(Boolean);
  const cityPlanLines = tripCitiesPlanEl.value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const city_stays = cityPlanLines
    .map((line) => {
      const m = line.match(/^(.*?)(?:\s+(\d+))?$/);
      const city = (m?.[1] || "").trim();
      const nights = parseInt((m?.[2] || "0").trim(), 10);
      return { city, nights: Number.isFinite(nights) ? nights : 0 };
    })
    .filter((x) => x.city);
  const cities_to_visit = city_stays.map((x) => x.city);

  return normalizeTripInfo({
    guest_names,
    destination_country: tripDestinationCountryEl.value.trim(),
    cities_to_visit,
    city_stays,
    travel_start_date: tripTravelStartDateEl.value.trim(),
    travel_end_date: tripTravelEndDateEl.value.trim(),
    num_nights: parseInt(tripNumNightsEl.value || "0", 10) || 0,
    origin_city: (tripOriginCityEl?.value || "").trim(),
    origin_airport: (tripOriginAirportEl?.value || "").trim().toUpperCase(),
    return_point: (tripReturnPointEl?.value || "").trim(),
    destination_airport_hint: (tripDestinationAirportHintEl?.value || "").trim().toUpperCase(),
    return_airport_hint: (tripReturnAirportHintEl?.value || "").trim().toUpperCase(),
    travel_purpose: (tripTravelPurposeEl?.value || "").trim(),
    traveler_profile: (tripTravelerProfileEl?.value || "").trim(),
    additional_info: (tripAdditionalInfoEl?.value || "").trim(),
  });
}

async function loadFilteredFiles() {
  const inputDir = (inputDirEl?.value || "").trim() || "input";
  const tableEl = document.getElementById("filteredFilesTable");
  const statusEl = document.getElementById("filteredFilesStatus");
  if (!tableEl) return;

  tableEl.innerHTML = "";
  if (statusEl) statusEl.textContent = "";

  try {
    const pid = getProjectId();
    const res = await fetch(`/api/booking/filtered-files?input_dir=${encodeURIComponent(inputDir)}${pid ? `&project_id=${pid}` : ''}`);
    const data = await res.json();

    if (!data.matched || data.matched.length === 0) {
      tableEl.innerHTML = `<div style="padding:10px; background:#fef2f2; border-radius:6px; color:#991b1b; font-size:0.85em;">
        ⚠️ Chưa có file nào khớp tiền tố trong <b>${inputDir}</b>.
        Hãy chạy phân loại → lưu → chuyển file trước.
      </div>`;
      if (statusEl) statusEl.textContent = `(0/${data.total || 0} file)`;
      return;
    }

    if (statusEl) statusEl.textContent = `(${data.matched.length}/${data.total} file)`;

    const rows = data.matched.map((f, i) =>
      `<div style="display:flex; align-items:center; gap:8px; padding:4px 10px; font-size:0.85em; ${i % 2 === 0 ? 'background:rgba(99,102,241,0.05);' : ''}">
        <span style="padding:1px 6px; background:#e0e7ff; color:#4338ca; border-radius:10px; font-size:0.8em; white-space:nowrap;">${f.label}</span>
        <span style="color:#374151; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${f.filename}">📄 ${f.filename}</span>
      </div>`
    ).join("");

    let html = `<div style="border:1px solid #e5e7eb; border-radius:6px; overflow:hidden; max-height:220px; overflow-y:auto;">
      ${rows}
    </div>`;

    if (data.other && data.other.length > 0) {
      html += `<details style="margin-top:6px;">
        <summary style="cursor:pointer; font-size:0.8em; color:#9ca3af;">📁 ${data.other.length} file khác (bỏ qua)</summary>
        <div style="padding:4px 10px; font-size:0.8em; color:#9ca3af; max-height:120px; overflow-y:auto;">
          ${data.other.map(f => `<div style="padding:1px 0;">• ${f.filename}</div>`).join("")}
        </div>
      </details>`;
    }

    tableEl.innerHTML = html;
  } catch (e) {
    tableEl.innerHTML = `<div style="color:#dc2626; font-size:0.85em;">❌ Lỗi: ${e.message}</div>`;
  }
}

async function extractTripInfo() {
  const inputDir = (inputDirEl?.value || "").trim() || "input";
  const originalBtnText = extractTripBtn.textContent;
  extractTripBtn.textContent = "⏳ Đang trích xuất...";
  extractTripBtn.disabled = true;

  // Step 1: Show which files will be read
  let fileListHtml = "";
  let matchedCount = 0;
  try {
    const fRes = await fetch(`/api/booking/filtered-files?input_dir=${encodeURIComponent(inputDir)}`);
    const fData = await fRes.json();
    matchedCount = fData.matched?.length || 0;
    if (fData.matched && fData.matched.length > 0) {
      fileListHtml = fData.matched.map((f, i) =>
        `<div style="padding:3px 0; display:flex; align-items:center; gap:6px;">
          <span class="extract-spinner" style="display:inline-block; width:12px; height:12px; border:2px solid #3b82f6; border-top-color:transparent; border-radius:50%; animation:spin 0.8s linear infinite;"></span>
          <span style="color:#1e293b; font-size:0.85em;">📄 ${f.filename}</span>
        </div>`
      ).join("");
    }
  } catch(e) {}

  tripInfoPanelEl.innerHTML = `
    <style>@keyframes spin{to{transform:rotate(360deg)}}</style>
    <div style="padding:16px; background:#f0f9ff; border:1px solid #bae6fd; border-radius:8px;">
      <div style="display:flex; align-items:center; gap:10px; margin-bottom:10px;">
        <div style="width:18px; height:18px; border:3px solid #3b82f6; border-top-color:transparent; border-radius:50%; animation:spin 0.8s linear infinite;"></div>
        <span style="font-weight:600; color:#1e40af; font-size:1em;">Đang trích xuất thông tin chuyến đi...</span>
      </div>
      <div class="extract-steps" style="display:flex; gap:6px; margin-bottom:12px; flex-wrap:wrap;">
        <span style="padding:3px 10px; background:#dcfce7; color:#166534; border-radius:14px; font-size:0.8em; border:1px solid #86efac;">① Quét file ✅</span>
        <span style="padding:3px 10px; background:#3b82f6; color:#fff; border-radius:14px; font-size:0.8em; font-weight:600;">② Đọc nội dung...</span>
        <span style="padding:3px 10px; background:#e2e8f0; color:#94a3b8; border-radius:14px; font-size:0.8em;">③ AI phân tích</span>
      </div>
      ${fileListHtml ? `<div style="background:#fff; border-radius:6px; padding:8px 12px; border:1px solid #e2e8f0; max-height:200px; overflow-y:auto;">
        <div style="font-size:0.75em; color:#64748b; margin-bottom:4px; font-weight:600; text-transform:uppercase; letter-spacing:0.5px;">📂 Đang đọc ${matchedCount} file</div>
        ${fileListHtml}
      </div>` : ""}
      <div style="margin-top:8px; font-size:0.78em; color:#94a3b8;">⏱️ Có thể mất 30s – 2 phút tùy số file</div>
    </div>`;

  // Step 2: update to AI phase after a delay
  const phaseTimer = setTimeout(() => {
    const steps = tripInfoPanelEl.querySelectorAll(".extract-steps > span");
    if (steps.length >= 3) {
      steps[1].style.background = "#dcfce7"; steps[1].style.color = "#166534"; steps[1].style.border = "1px solid #86efac"; steps[1].style.fontWeight = "normal"; steps[1].textContent = "② Đọc nội dung ✅";
      steps[2].style.background = "#3b82f6"; steps[2].style.color = "#fff"; steps[2].style.fontWeight = "600"; steps[2].textContent = "③ AI đang phân tích...";
    }
    // Stop file spinners
    tripInfoPanelEl.querySelectorAll(".extract-spinner").forEach(s => {
      s.style.animation = "none"; s.style.border = "none"; s.innerHTML = "✅"; s.style.fontSize = "12px";
    });
  }, 5000);

  try {
    const res = await fetch("/api/booking/extract_trip", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input_dir: inputDir, project_id: getProjectId() }),
    });

    clearTimeout(phaseTimer);
    const data = await res.json();

    if (!res.ok) {
      tripInfoPanelEl.innerHTML = `<div style="padding:12px; color:#dc2626;">❌ Lỗi: ${data.error || "Không thể trích xuất"}</div>`;
      return;
    }

    setTripInfoForm(data.trip_info);
    prefillSerpPassengerInfo(); // Update Flight tab immediately
    tripInfoPanelEl.innerHTML = `<div style="padding:12px; color:#34d399; font-weight:600;">
      ✅ Trích xuất thành công! Kiểm tra và bổ sung thông tin bên dưới → 💾 Lưu.
    </div>`;
  } catch (error) {
    clearTimeout(phaseTimer);
    tripInfoPanelEl.innerHTML = `<div style="padding:12px; color:#dc2626;">❌ Lỗi: ${error.message}</div>`;
  } finally {
    extractTripBtn.textContent = originalBtnText;
    extractTripBtn.disabled = false;
  }
}

/* Map IATA codes to popular Countries */
const IATA_TO_COUNTRY = {
  "YYZ": "Canada", "YVR": "Canada", "YUL": "Canada", "YYC": "Canada", "YOW": "Canada",
  "CDG": "France", "ORY": "France", "NCE": "France", "LYS": "France",
  "SYD": "Australia", "MEL": "Australia", "BNE": "Australia", "PER": "Australia", "ADL": "Australia",
  "LHR": "United Kingdom", "LGW": "United Kingdom", "MAN": "United Kingdom", "EDI": "United Kingdom",
  "JFK": "USA", "LAX": "USA", "ORD": "USA", "SFO": "USA", "MIA": "USA", "EWR": "USA", "SEA": "USA",
  "FRA": "Germany", "MUC": "Germany", "BER": "Germany", "DUS": "Germany",
  "FCO": "Italy", "MXP": "Italy", "VCE": "Italy", "NAP": "Italy",
  "HND": "Japan", "NRT": "Japan", "KIX": "Japan", "NGO": "Japan",
  "ICN": "South Korea", "GMP": "South Korea", "CJU": "South Korea",
  "PEK": "China", "PVG": "China", "CAN": "China", "SZX": "China",
  "MAD": "Spain", "BCN": "Spain", "AGP": "Spain", "PMI": "Spain",
  "AKL": "New Zealand", "WLG": "New Zealand", "CHC": "New Zealand",
  "DEL": "India", "BOM": "India", "BLR": "India"
};

async function saveTripInfo() {
  const originalBtnText = saveTripInfoBtn.textContent;
  saveTripInfoBtn.textContent = "⏳ Đang lưu...";
  saveTripInfoBtn.disabled = true;
  try {
    // Đồng bộ ngược: Lấy dữ liệu tên từ ô 'Danh sách hành khách' (Tab Máy Bay) đè lại vào Form Ẩn
    // Để nếu User có tự tay sửa tên ở Tab Máy Bay thì bấm Lưu vẫn nhận được.
    const serpPassengerNamesEl = document.getElementById("serpPassengerNames");
    const tripGuestNamesEl = document.getElementById("tripGuestNames");
    if (serpPassengerNamesEl && tripGuestNamesEl) {
      if (serpPassengerNamesEl.value.trim() !== "") {
          tripGuestNamesEl.value = serpPassengerNamesEl.value;
      }
    }

    // Lắng nghe IATA sân bay khứ hồi từ form chuyến bay
    const serpArrivalIdEl = document.getElementById("serpArrivalId");
    if (serpArrivalIdEl && serpArrivalIdEl.value.trim() !== "") {
      const arrCode = serpArrivalIdEl.value.trim().toUpperCase();
      if (IATA_TO_COUNTRY[arrCode]) {
        document.getElementById("tripDestinationCountry").value = IATA_TO_COUNTRY[arrCode];
      }
    }
    // Đồng bộ ngược: Lấy ngày đi/về từ form máy bay đè lại Form Ẩn
    const serpOutboundDateEl = document.getElementById("serpOutboundDate");
    const tripTravelStartDateEl = document.getElementById("tripTravelStartDate");
    if (serpOutboundDateEl && tripTravelStartDateEl && serpOutboundDateEl.value) {
      tripTravelStartDateEl.value = serpOutboundDateEl.value;
    }

    const serpReturnDateEl = document.getElementById("serpReturnDate");
    const tripTravelEndDateEl = document.getElementById("tripTravelEndDate");
    if (serpReturnDateEl && tripTravelEndDateEl && serpReturnDateEl.value) {
      tripTravelEndDateEl.value = serpReturnDateEl.value;
    }

    // Cập nhật lại tổng số đêm nếu có thay đổi ngày
    if (typeof calcTripNights === 'function') {
      calcTripNights();
    }

    const tripInfo = getTripInfoFromForm();
    const res = await fetch("/api/booking/trip/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ trip_info: tripInfo, project_id: getProjectId() }),
    });
    const data = await res.json();
    if (!res.ok) {
      tripInfoPanelEl.textContent = `❌ Lỗi lưu: ${data.error || "Không thể lưu"}`;
      return;
    }
    setTripInfoForm(data.trip_info);
    tripInfoPanelEl.textContent = "✅ Đã lưu thông tin chuyến đi.";
    // Auto-refresh: update flight tab with latest saved data
    prefillSerpPassengerInfo();
  } catch (error) {
    tripInfoPanelEl.textContent = `❌ Lỗi lưu: ${error.message}`;
  } finally {
    saveTripInfoBtn.textContent = originalBtnText;
    saveTripInfoBtn.disabled = false;
  }
}

async function loadLatestTripInfo() {
  try {
    const res = await fetch("/api/booking/trip/latest" + (getProjectId() ? `?project_id=${getProjectId()}` : ""));
    const data = await res.json();
    setTripInfoForm(data.trip_info || {});
  } catch (error) {
    setTripInfoForm({});
  }
}

// ==================== CITY WIZARD & DATE LOGIC ====================

const CITY_DB = {
  "France": ["Paris", "Lyon", "Marseille", "Nice", "Bordeaux"],
  "Canada": ["Toronto", "Vancouver", "Montreal", "Ottawa", "Calgary"],
  "Australia": ["Sydney", "Melbourne", "Brisbane", "Perth", "Adelaide"],
  "United Kingdom": ["London", "Edinburgh", "Manchester", "Birmingham", "Glasgow"],
  "USA": ["New York", "Los Angeles", "Chicago", "Houston", "Miami"],
  "Germany": ["Berlin", "Munich", "Frankfurt", "Hamburg", "Cologne"],
  "Italy": ["Rome", "Milan", "Venice", "Florence", "Naples"],
  "Japan": ["Tokyo", "Osaka", "Kyoto", "Nagoya", "Sapporo"],
  "South Korea": ["Seoul", "Busan", "Incheon", "Jeju", "Daegu"],
  "China": ["Beijing", "Shanghai", "Guangzhou", "Shenzhen", "Chengdu"],
  "Spain": ["Madrid", "Barcelona", "Valencia", "Seville", "Bilbao"],
  "New Zealand": ["Auckland", "Wellington", "Christchurch", "Queenstown", "Hamilton"]
};

// Auto-calculate nights
function calcTripNights() {
  if (typeof tripTravelStartDateEl !== 'undefined' && typeof tripTravelEndDateEl !== 'undefined' && typeof tripNumNightsEl !== 'undefined') {
    const start = new Date(tripTravelStartDateEl.value);
    const end = new Date(tripTravelEndDateEl.value);
    if (!isNaN(start) && !isNaN(end) && end >= start) {
      const nights = Math.ceil((end - start) / (1000 * 60 * 60 * 24));
      tripNumNightsEl.value = nights;
    }
  }
}

document.addEventListener("DOMContentLoaded", () => {
  if (typeof tripTravelStartDateEl !== 'undefined') tripTravelStartDateEl.addEventListener("change", calcTripNights);
  if (typeof tripTravelEndDateEl !== 'undefined') tripTravelEndDateEl.addEventListener("change", calcTripNights);

  // City Wizard Modal Logic
  const btnOpenCityWizard = document.getElementById("btnOpenCityWizard");
  const cityWizardModal = document.getElementById("cityWizardModal");
  const cityWizardList = document.getElementById("cityWizardList");
  const btnAddCustomCity = document.getElementById("btnAddCustomCity");
  const btnCityWizardConfirm = document.getElementById("btnCityWizardConfirm");

  if (btnOpenCityWizard && cityWizardModal) {
    btnOpenCityWizard.addEventListener("click", () => {
      const country = typeof tripDestinationCountryEl !== 'undefined' ? tripDestinationCountryEl.value.trim() : "";
      cityWizardList.innerHTML = "";
      
      let cities = [];
      if (country && CITY_DB[country] && CITY_DB[country].length > 0) {
        cities = [...CITY_DB[country]];
      } else if (country) {
        // Find partial match for convenience
        for (const [key, value] of Object.entries(CITY_DB)) {
          if (key.toLowerCase().includes(country.toLowerCase())) {
            cities = [...value];
            break;
          }
        }
      }
      
      // Always show at least 3 rows
      if (cities.length < 3) {
        const toAdd = 3 - cities.length;
        for (let i = 0; i < toAdd; i++) {
          cities.push("");
        }
      }
      
      cities.forEach(city => addCityRow(city));
      cityWizardModal.showModal();
    });
  }

  function addCityRow(cityName = "") {
    const row = document.createElement("div");
    row.className = "city-row";
    row.innerHTML = `
      <input type="text" class="cw-city-name" placeholder="Tên thành phố" value="${cityName}" />
      <input type="number" class="cw-city-nights" placeholder="Đêm" min="0" value="" />
      <button type="button" onclick="this.parentElement.remove()" title="Xóa">🗑️</button>
    `;
    if (cityWizardList) {
      cityWizardList.appendChild(row);
    }
  }

  if (btnAddCustomCity) {
    btnAddCustomCity.addEventListener("click", () => addCityRow(""));
  }

  if (btnCityWizardConfirm) {
    btnCityWizardConfirm.addEventListener("click", () => {
      const rows = cityWizardList.querySelectorAll(".city-row");
      const lines = [];
      rows.forEach(row => {
        const name = row.querySelector(".cw-city-name").value.trim();
        const nights = parseInt(row.querySelector(".cw-city-nights").value);
        if (name && !isNaN(nights) && nights > 0) {
          lines.push(`${name} (${nights})`);
        }
      });
      
      if (lines.length > 0 && typeof tripCitiesPlanEl !== 'undefined') {
        tripCitiesPlanEl.value = lines.join("\n");
      }
      cityWizardModal.close();
    });
  }
});
