type MessageData = {
  contactName?: string;
  fullJid?: string;
  result: unknown;
};

type PageMessagePayload = {
  type: "message";
  data: Record<string, MessageData>;
};

const PAGE_BUNDLE_RELATIVE_URL = "__PAGE_BUNDLE_URL__";

function injectPageBundleIntoMainWorld() {
  if (import.meta.env.DEV) {
    return;
  }

  const src = chrome.runtime.getURL(PAGE_BUNDLE_RELATIVE_URL);
  if (document.querySelector(`script[data-wa-main-bundle=\"1\"][src=\"${src}\"]`)) {
    return;
  }

  const script = document.createElement("script");
  script.type = "module";
  script.src = src;
  script.dataset.waMainBundle = "1";

  const parent = document.head ?? document.documentElement;
  if (!parent) return;

  parent.appendChild(script);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isPageMessagePayload(value: unknown): value is PageMessagePayload {
  if (!isObject(value)) return false;
  if (value.type !== "message") return false;
  if (!isObject(value.data)) return false;
  return true;
}

injectPageBundleIntoMainWorld();

const MAX_MESSAGES = 500;
const FLUSH_DELAY_MS = 500;

// Every write stores the whole history, so messages are grouped into one write per flush.
// Flushes never overlap: concurrent read-then-write would lose messages.
let queue: PageMessagePayload["data"][] = [];
let flushScheduled = false;

function scheduleFlush() {
  if (flushScheduled) return;
  flushScheduled = true;
  setTimeout(flush, FLUSH_DELAY_MS);
}

async function flush() {
  const batch = queue;
  queue = [];

  try {
    const stored = await chrome.storage.local.get("messages");
    const current = Array.isArray(stored.messages) ? stored.messages : [];
    await chrome.storage.local.set({
      messages: [...batch.reverse(), ...current].slice(0, MAX_MESSAGES),
    });
  } catch (err) {
    console.warn("[storage-bridge] failed to persist messages", err);
  } finally {
    flushScheduled = false;
    if (queue.length) scheduleFlush();
  }
}

window.addEventListener("message", (event) => {
  if (event.source !== window) return;
  if (!isPageMessagePayload(event.data)) return;

  queue.push(event.data.data);
  scheduleFlush();
});
