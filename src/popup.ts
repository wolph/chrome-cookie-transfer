/**
 * Chrome Cookie Transfer - popup.ts
 *
 * Export all cookies as a portable JSON file on the source machine,
 * then import them on the target machine. Cookies are transferred in
 * plaintext via Chrome's chrome.cookies API so no DPAPI / App-Bound
 * encryption issues arise when moving between computers.
 */

type StatusType = "info" | "success" | "error";

interface ExportMeta {
  version: number;
  exportedAt: string;
  cookieCount: number;
  chromeVersion: string;
}

interface CookieExportPayload {
  _meta: ExportMeta;
  cookies: chrome.cookies.Cookie[];
}

const statusEl = document.getElementById("status") as HTMLDivElement;
const progressEl = document.getElementById("progress") as HTMLDivElement;
const progressBar = document.getElementById("progressBar") as HTMLDivElement;
const exportBtn = document.getElementById("exportBtn") as HTMLButtonElement;
const importBtn = document.getElementById("importBtn") as HTMLButtonElement;
const fileInput = document.getElementById("fileInput") as HTMLInputElement;

/* ------------------------------------------------------------------ */
/*  Helpers                                                           */
/* ------------------------------------------------------------------ */

function setStatus(msg: string, type: StatusType = "info"): void {
  statusEl.textContent = msg;
  statusEl.className = "status " + type;
}

function showProgress(pct: number): void {
  progressEl.hidden = false;
  progressBar.style.width = Math.min(100, Math.round(pct)) + "%";
}

function hideProgress(): void {
  progressEl.hidden = true;
  progressBar.style.width = "0%";
}

function disableButtons(disabled: boolean): void {
  exportBtn.disabled = disabled;
  importBtn.disabled = disabled;
}

/** Minimal runtime check that an object looks like a cookie. */
function isValidCookie(obj: unknown): obj is chrome.cookies.Cookie {
  return (
    typeof obj === "object" &&
    obj !== null &&
    typeof (obj as Record<string, unknown>).name === "string" &&
    typeof (obj as Record<string, unknown>).domain === "string"
  );
}

/* ------------------------------------------------------------------ */
/*  Export                                                             */
/* ------------------------------------------------------------------ */

exportBtn.addEventListener("click", async () => {
  disableButtons(true);
  hideProgress();
  setStatus("Reading cookies\u2026", "info");

  try {
    const cookies: chrome.cookies.Cookie[] = await chrome.cookies.getAll({});

    if (cookies.length === 0) {
      setStatus("No cookies found.", "error");
      disableButtons(false);
      return;
    }

    /* Build a clean export payload with metadata */
    const payload: CookieExportPayload = {
      _meta: {
        version: 1,
        exportedAt: new Date().toISOString(),
        cookieCount: cookies.length,
        chromeVersion:
          navigator.userAgent.match(/Chrome\/([\d.]+)/)?.[1] || "unknown",
      },
      cookies: cookies,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);

    await chrome.downloads.download({
      url: url,
      filename: "chrome_cookies_export.json",
      saveAs: true,
    });

    setStatus(
      "Exported " +
        cookies.length +
        " cookies. Save the file and copy it to the target machine.",
      "success",
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    setStatus("Export failed: " + message, "error");
  } finally {
    disableButtons(false);
  }
});

/* ------------------------------------------------------------------ */
/*  Import                                                            */
/* ------------------------------------------------------------------ */

importBtn.addEventListener("click", () => fileInput.click());

fileInput.addEventListener("change", async (e: Event) => {
  const target = e.target as HTMLInputElement;
  const file = target.files?.[0];
  if (!file) return;

  disableButtons(true);
  hideProgress();
  setStatus("Reading file\u2026", "info");

  try {
    const text: string = await file.text();
    let cookies: chrome.cookies.Cookie[];

    /* Accept both wrapped format { _meta, cookies } and plain array */
    const parsed: unknown = JSON.parse(text);
    let rawCookies: unknown[];
    if (Array.isArray(parsed)) {
      rawCookies = parsed;
    } else if (
      parsed !== null &&
      typeof parsed === "object" &&
      "cookies" in parsed &&
      Array.isArray((parsed as CookieExportPayload).cookies)
    ) {
      rawCookies = (parsed as CookieExportPayload).cookies;
    } else {
      throw new Error("Invalid format: expected an array or { cookies: [...] }");
    }

    /* Validate each entry has required cookie properties */
    cookies = rawCookies.filter(isValidCookie);
    if (cookies.length === 0) {
      throw new Error(
        "No valid cookies found. Each cookie must have at least 'name' and 'domain' properties.",
      );
    }

    const total: number = cookies.length;
    let imported = 0;
    let failed = 0;
    const errors: Record<string, number> = {};

    setStatus("Importing " + total + " cookies\u2026", "info");
    showProgress(0);

    for (let i = 0; i < total; i++) {
      const c: chrome.cookies.Cookie = cookies[i];

      try {
        const domain: string = c.domain || "";
        const secure: boolean = !!c.secure;
        const protocol: string = secure ? "https" : "http";
        const cleanDomain: string = domain.startsWith(".")
          ? domain.substring(1)
          : domain;
        const path: string = c.path || "/";
        const url: string = protocol + "://" + cleanDomain + path;

        const details: chrome.cookies.SetDetails = {
          url: url,
          name: c.name,
          value: c.value ?? "",
          path: path,
          secure: secure,
          httpOnly: !!c.httpOnly,
          sameSite: c.sameSite || "unspecified",
        };

        if (c.expirationDate && c.expirationDate > 0) {
          details.expirationDate = c.expirationDate;
        }
        if (domain.startsWith(".")) {
          details.domain = domain;
        }

        await chrome.cookies.set(details);
        imported++;
      } catch (err: unknown) {
        failed++;
        const key = err instanceof Error ? err.message : "unknown";
        errors[key] = (errors[key] || 0) + 1;
      }

      if ((i + 1) % 50 === 0 || i === total - 1) {
        showProgress(((i + 1) / total) * 100);
        setStatus(
          "Progress: " +
            (i + 1) +
            "/" +
            total +
            " (" +
            imported +
            " ok, " +
            failed +
            " failed)",
          "info",
        );
      }
    }

    /* Summary */
    let summary: string =
      "Done! " +
      imported +
      " imported, " +
      failed +
      " failed (of " +
      total +
      ").";
    if (failed > 0 && Object.keys(errors).length > 0) {
      const top = Object.entries(errors)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3);
      summary +=
        " Top errors: " +
        top.map(([msg, n]) => msg + " (" + n + ")").join("; ");
    }
    setStatus(summary, imported > 0 ? "success" : "error");
    showProgress(100);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    setStatus("Import failed: " + message, "error");
    hideProgress();
  } finally {
    disableButtons(false);
    fileInput.value = ""; // allow re-selecting same file
  }
});
