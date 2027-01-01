// Event Listeners
// Extracted from app.js

// ==================== EVENT LISTENERS ====================

if (refreshBtn) refreshBtn.addEventListener("click", fetchFiles);
if (loadStepsBtn) loadStepsBtn.addEventListener("click", loadSteps);
if (runItineraryBtn) runItineraryBtn.addEventListener("click", runItinerary);
if (runAllBtn) runAllBtn.addEventListener("click", runAll);
if (saveItineraryContextBtn) saveItineraryContextBtn.addEventListener("click", saveItineraryContext);
if (extractTripBtn) extractTripBtn.addEventListener("click", extractTripInfo);
if (saveTripInfoBtn) saveTripInfoBtn.addEventListener("click", saveTripInfo);
if (analyzeSampleV2Btn) analyzeSampleV2Btn.addEventListener("click", analyzeSampleLetterV2);
if (generateLetterV2Btn) generateLetterV2Btn.addEventListener("click", generateLetterV2);
if (bookingModeHotelBtn) bookingModeHotelBtn.addEventListener("click", () => setBookingMode("hotel"));
if (bookingModeFlightBtn) bookingModeFlightBtn.addEventListener("click", () => setBookingMode("flight"));
if (loadClassifierFilesBtn) loadClassifierFilesBtn.addEventListener("click", loadClassifierFiles);
if (runClassifierBtn) runClassifierBtn.addEventListener("click", runClassifier);
if (pdfBuildSplitFormBtn) {
  pdfBuildSplitFormBtn.addEventListener("click", buildPdfManualSegments);
}
if (pdfRunSplitBtn) {
  pdfRunSplitBtn.addEventListener("click", runPdfManualSplit);
}
if (pdfRunMergeBtn) {
  pdfRunMergeBtn.addEventListener("click", runPdfMerge);
}
if (pdfRunRenameBtn) {
  pdfRunRenameBtn.addEventListener("click", runPdfRename);
}
if (pdfRenameGenBtn) {
  pdfRenameGenBtn.addEventListener("click", genPdfRenameDocType);
}
if (pdfRenamePrefixEl) {
  pdfRenamePrefixEl.addEventListener("change", updatePdfRenamePreview);
}
if (pdfRenameDocTypeEl) {
  pdfRenameDocTypeEl.addEventListener("change", updatePdfRenamePreview);
}
if (pdfRenameDocTypeCustomEl) {
  pdfRenameDocTypeCustomEl.addEventListener("input", updatePdfRenamePreview);
}
if (pdfMergeGenBtn) {
  pdfMergeGenBtn.addEventListener("click", genPdfMergeDocType);
}
if (pdfMergePrefixEl) {
  pdfMergePrefixEl.addEventListener("change", updatePdfMergePreview);
}
if (pdfMergeDocTypeEl) {
  pdfMergeDocTypeEl.addEventListener("change", updatePdfMergePreview);
}
if (pdfMergeDocTypeCustomEl) {
  pdfMergeDocTypeCustomEl.addEventListener("input", updatePdfMergePreview);
}

// PDF Export helpers
function printIframeAsPdf(iframeEl, title) {
  const iframeDoc = iframeEl.contentDocument || iframeEl.contentWindow?.document;
  if (!iframeDoc || !iframeDoc.body || iframeDoc.body.innerHTML.trim() === "") {
    alert("Chưa có nội dung để xuất PDF.");
    return;
  }

  const printWin = window.open("", "_blank");
  if (!printWin) {
    alert("Trình duyệt đã chặn cửa sổ popup. Vui lòng cho phép popup rồi thử lại.");
    return;
  }

  // Clone iframe HTML content and add print-optimized styles
  const htmlContent = iframeDoc.documentElement.outerHTML;
  printWin.document.open();
  printWin.document.write(htmlContent);
  printWin.document.close();

  // Add print-friendly CSS
  const style = printWin.document.createElement("style");
  style.textContent = `
    @media print {
      body { margin: 0; }
      @page { size: A4; margin: 10mm; }
    }
  `;
  printWin.document.head.appendChild(style);

  // Wait for content to load, then trigger print
  printWin.onload = () => {
    setTimeout(() => {
      printWin.print();
    }, 300);
  };

  // Fallback if onload doesn't fire
  setTimeout(() => {
    printWin.print();
  }, 800);
}

if (exportItineraryPdfBtn) exportItineraryPdfBtn.addEventListener("click", () => {
  printIframeAsPdf(itineraryResultEl, "Travel Itinerary");
});

if (exportCombinedItineraryPdfBtn) exportCombinedItineraryPdfBtn.addEventListener("click", () => {
  printIframeAsPdf(combinedItineraryResultEl, "Travel Itinerary");
});

if (stepsListEl) {
  stepsListEl.addEventListener("click", (event) => {
    const btn = event.target.closest(".step-btn");
    if (btn) {
      if (btn.disabled) return;
      const step = btn.dataset.step;
      const done = btn.dataset.done === "true";
      if (step) runStep(step, done);
      return;
    }

    const toggle = event.target.closest(".step-log-toggle");
    if (!toggle) return;
    const step = toggle.dataset.stepLogToggle;
    if (!step) return;
    if (activeStepLog === step) {
      showStepLog(step, false);
    } else {
      showStepLog(step, true);
    }
  });
}

if (stepsListEl) {
  stepsListEl.addEventListener("input", (event) => {
    const target = event.target;
    if (target && target.id === "writerContext") {
      writerContextCache = target.value || "";
    }
  });
}

tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => setActiveTab(btn.dataset.tab));
});

if (addTranslateFlowBtn) {
  addTranslateFlowBtn.addEventListener("click", async () => {
    await loadTranslationTemplates();
    createTranslateFlow();
  });
}
if (addTranslateFlowBtnFallback) {
  addTranslateFlowBtnFallback.addEventListener("click", async () => {
    await loadTranslationTemplates();
    createTranslateFlow();
  });
}
if (bulkCheckBtn) {
  bulkCheckBtn.addEventListener("click", () => runBulkBilingualCheck());
}
if (bulkCreateStreamsBtn) {
  bulkCreateStreamsBtn.addEventListener("click", () => bulkCreateTranslateStreams());
}
if (bulkTranslateAllBtn) {
  bulkTranslateAllBtn.addEventListener("click", () => runTranslateAll());
}
if (bulkPrintAllPdfBtn) {
  bulkPrintAllPdfBtn.addEventListener("click", () => printAllTranslationFlows());
}

// Workspace-based translation events
if (workspaceScanBtn) {
  workspaceScanBtn.addEventListener("click", () => runWorkspaceScan());
}
if (workspaceScanAllBtn) {
  workspaceScanAllBtn.addEventListener("click", () => runAllWorkspacesScan());
}
if (refreshWorkspacesBtn) {
  refreshWorkspacesBtn.addEventListener("click", () => loadTranslationWorkspaces());
}
if (markCompleteBtn) {
  markCompleteBtn.addEventListener("click", () => markWorkspaceComplete());
}

window.addEventListener("load", async () => {
  setActiveTab("precheck");

  // Keep boot resilient: one failing task must not block the rest.
  const safeAwait = async (label, fn) => {
    try {
      await fn();
    } catch (e) {
      console.warn(`[boot] ${label} failed:`, e);
    }
  };

  await safeAwait("fetchFiles", () => fetchFiles());
  await safeAwait("loadSteps", () => loadSteps());
  await safeAwait("loadSavedSelection", () => loadSavedSelection());
  await safeAwait("loadLatestTripInfo", () => loadLatestTripInfo());
  await safeAwait("loadClassifierFiles", () => loadClassifierFiles());
  await safeAwait("initTranslationSection", () => initTranslationSection());
  await safeAwait("loadLatestLetterV2", () => loadLatestLetterV2());

  try {
    initSerpFlightUI();
  } catch (e) {
    console.warn("[boot] initSerpFlightUI failed:", e);
  }
  try {
    setBookingMode("hotel");
  } catch (e) {
    console.warn("[boot] setBookingMode failed:", e);
  }
  try {
    syncCombinedPreviews();
  } catch (e) {
    console.warn("[boot] syncCombinedPreviews failed:", e);
  }

  await safeAwait("loadOutputHistory", () => loadOutputHistory());
  await safeAwait("checkDriveFolderStatus", () => checkDriveFolderStatus()); // Show Push-to-Drive button if Drive folders exist
  await safeAwait("loadTranslationWorkspaces", () => loadTranslationWorkspaces()); // Load workspace dropdown
});


// ==================== PIPELINE BUTTON LISTENERS ====================
const sendToInputBtn = document.getElementById("sendToInputBtn");
if (sendToInputBtn) {
  sendToInputBtn.addEventListener("click", sendToInput);
}

// Pre-check / Process button listeners
const precheckScanBtn = document.getElementById("precheckScanBtn");
if (precheckScanBtn) {
  precheckScanBtn.addEventListener("click", precheckScan);
}
const applyRenameBtn = document.getElementById("applyRenameBtn");
if (applyRenameBtn) {
  applyRenameBtn.addEventListener("click", applyRename);
}
const sendMultiToSplitterBtn = document.getElementById("sendMultiToSplitterBtn");
if (sendMultiToSplitterBtn) {
  sendMultiToSplitterBtn.addEventListener("click", sendMultiToSplitter);
}
const pushToDriveBtn = document.getElementById("pushToDriveBtn");
if (pushToDriveBtn) {
  pushToDriveBtn.addEventListener("click", pushPipelineToDrive);
}

// Restore last classifier result on page load
(async function restoreClassifierResult() {
  try {
    // Try fetching from server (scans _temp_output folder)
    let data = null;
    try {
      const res = await fetch("/api/classifier/last-result");
      const json = await res.json();
      if (json.exists && json.copied && json.copied.length > 0) {
        data = json;
      }
    } catch(e) {}

    // Fallback: try localStorage
    if (!data) {
      const saved = localStorage.getItem("classifierLastResult");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.copied && parsed.copied.length > 0) data = parsed;
      }
    }

    if (!data) return;

    // Render result
    classifierResultEl.innerHTML = formatClassifierResult(data);
    setupClassifierRename();

    // Restore global vars
    window._classifierTempOutput = data._temp_output;
    window._classifierFinalOutput = data._final_output;

    // Show pipeline buttons + save button
    const pipelineBtns = document.getElementById("pipelineToInputBtns");
    if (pipelineBtns) {
      pipelineBtns.style.display = "flex";
      if (!document.getElementById("saveClassifierOutputBtn")) {
        const saveBtn = document.createElement("button");
        saveBtn.id = "saveClassifierOutputBtn";
        saveBtn.textContent = "💾 Lưu vào output folder";
        saveBtn.style.cssText = "background:#059669;color:#fff;padding:10px 20px;border:none;border-radius:8px;cursor:pointer;font-size:14px;";
        saveBtn.addEventListener("click", async () => {
          const cleanInput = confirm("Sau khi lưu, xóa luôn file input gốc để tiết kiệm dung lượng?\n\n• OK = Lưu + xóa input\n• Cancel = Chỉ lưu, giữ input");
          saveBtn.disabled = true;
          saveBtn.textContent = "⏳ Đang lưu...";
          try {
            const res = await fetch("/api/classifier/save-output", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                temp_output: window._classifierTempOutput,
                output_dir: window._classifierFinalOutput,
                clean_input: cleanInput,
                input_dir: classifierInputDirEl.value.trim() || "phanloai/input",
              }),
            });
            const result = await res.json();
            if (res.ok) {
              alert(`✅ Đã lưu ${result.file_count} file vào: ${result.output_dir}\n🧹 Đã dọn temp output.${cleanInput ? '\n🗑️ Đã xóa file input gốc.' : ''}`);
              localStorage.removeItem("classifierLastResult");
              classifierResultEl.innerHTML = "<div style='padding:12px; color:#34d399;'>✅ Đã lưu thành công. Chạy phân loại mới để xem kết quả.</div>";
              await loadClassifierFiles();
            } else {
              alert(`Lỗi: ${result.error}`);
            }
          } catch (e) {
            alert(`Lỗi: ${e.message}`);
          } finally {
            saveBtn.disabled = false;
            saveBtn.textContent = "💾 Lưu vào output folder";
          }
        });
        pipelineBtns.appendChild(saveBtn);
      }
    }
  } catch (e) { /* ignore restore errors */ }
})();

