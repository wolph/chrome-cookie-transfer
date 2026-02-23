/**
 * Chrome Cookie Transfer - popup.js
 *
 * Export all cookies as a portable JSON file on the source machine,
 * then import them on the target machine. Cookies are transferred in
 * plaintext via Chrome's chrome.cookies API so no DPAPI / App-Bound
 * encryption issues arise when moving between computers.
 */

const statusEl    = document.getElementById("status");
const progressEl  = document.getElementById("progress");
const progressBar = document.getElementById("progressBar");
const exportBtn   = document.getElementById("exportBtn");
const importBtn   = document.getElementById("importBtn");
const fileInput   = document.getElementById("fileInput");

/* ------------------------------------------------------------------ */
/*  Helpers                                                           */
/* ------------------------------------------------------------------ */

function setStatus(msg, type = "info") {
  statusEl.textContent = msg;
  statusEl.className   = "status " + type;
}

function showProgress(pct) {
  progressEl.hidden    = false;
  progressBar.style.width = Math.min(100, Math.round(pct)) + "%";
}

function hideProgress() {
  progressEl.hidden = true;
  progressBar.style.width = "0%";
}

function disableButtons(disabled) {
  exportBtn.disabled = disabled;
  importBtn.disabled = disabled;
}

/* ------------------------------------------------------------------ */
/*  Export                                                             */
/* ------------------------------------------------------------------ */

exportBtn.addEventListener("click", async () => {
  disableButtons(true);
  hideProgress();
  setStatus("Reading cookies\u2026", "info");

  try {
    const cookies = await chrome.cookies.getAll({});

    if (cookies.length === 0) {
      setStatus("No cookies found.", "error");
      disableButtons(false);
      return;
    }

    /* Build a clean export payload with metadata */
    const payload = {
      _meta: {
        version: 1,
        exportedAt: new Date().toISOString(),
        cookieCount: cookies.length,
        chromeVersion: navigator.userAgent.match(/Chrome\/([\d.]+)/)?.[1] || "unknown"
      },
      cookies: cookies
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url  = URL.createObjectURL(blob);

    await chrome.downloads.download({
      url: url,
      filename: "chrome_cookies_export.json",
      saveAs: true
    });

    setStatus("Exported " + cookies.length + " cookies. Save the file and copy it to the target machine.", "success");
  } catch (err) {
    setStatus("Export failed: " + err.message, "error");
  } finally {
    disableButtons(false);
  }
});

/* ------------------------------------------------------------------ */
/*  Import                                                            */
/* ------------------------------------------------------------------ */

importBtn.addEventListener("click", () => fileInput.click());

fileInput.addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;

  disableButtons(true);
  hideProgress();
  setStatus("Reading file\u2026", "info");

  try {
    const text = await file.text();
    let cookies;

    /* Accept both wrapped format { _meta, cookies } and plain array */
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) {
      cookies = parsed;
    } else if (parsed.cookies && Array.isArray(parsed.cookies)) {
      cookies = parsed.cookies;
    } else {
      throw new Error("Invalid format: expected an array or { cookies: [...] }");
    }

    const total    = cookies.length;
    let imported   = 0;
    let failed     = 0;
    const errors   = {};            // group error messages for summary

    setStatus("Importing " + total + " cookies\u2026", "info");
    showProgress(0);

    for (let i = 0; i < total; i++) {
      const c = cookies[i];

      try {
        const domain      = c.domain || "";
        const secure      = !!c.secure;
        const protocol    = secure ? "https" : "http";
        const cleanDomain = domain.startsWith(".") ? domain.substring(1) : domain;
        const path        = c.path || "/";
        const url         = protocol + "://" + cleanDomain + path;

        const details = {
          url:      url,
          name:     c.name,
          value:    c.value ?? "",
          path:     path,
          secure:   secure,
          httpOnly: !!c.httpOnly,
          sameSite: c.sameSite || "unspecified"
        };

        if (c.expirationDate && c.expirationDate > 0) {
          details.expirationDate = c.expirationDate;
        }
        if (domain.startsWith(".")) {
          details.domain = domain;
        }

        await chrome.cookies.set(details);
        imported++;
      } catch (err) {
        failed++;
        const key = err.message || "unknown";
        errors[key] = (errors[key] || 0) + 1;
      }

      if ((i + 1) % 50 === 0 || i === total - 1) {
        showProgress(((i + 1) / total) * 100);
        setStatus(
          "Progress: " + (i + 1) + "/" + total +
          " (" + imported + " ok, " + failed + " failed)",
          "info"
        );
      }
    }

    /* Summary */
    let summary = "Done! " + imported + " imported, " + failed + " failed (of " + total + ").";
    if (failed > 0 && Object.keys(errors).length > 0) {
      const top = Object.entries(errors).sort((a, b) => b[1] - a[1]).slice(0, 3);
      summary += " Top errors: " + top.map(([msg, n]) => msg + " (" + n + ")").join("; ");
    }
    setStatus(summary, imported > 0 ? "success" : "error");
    showProgress(100);
  } catch (err) {
    setStatus("Import failed: " + err.message, "error");
    hideProgress();
  } finally {
    disableButtons(false);
    fileInput.value = "";            // allow re-selecting same file
  }
});
