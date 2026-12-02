// Captures incoming messages: `WAWap.decodeDecompressedStanza` gives us the stanza tags and
// `WAWebMsgProcessingDecryptEnc.decryptEnc` the decrypted message. Both hooks only observe;
// WhatsApp receives the original results.

import { injectToFunction } from "./wa";

let installed = false;
let stanzaInstalled = false;

const MAX_STANZAS = 500;
const messagesStanzas = new Map<string, any>();

type Capture = { decryptArgs: any; plaintext: Uint8Array; stanza: any };

// Captured messages are processed while the browser is idle, so decryption never waits
// for us. A single callback drains the queue, however many messages arrive.
const pending: Capture[] = [];
let drainScheduled = false;

function scheduleDrain() {
  if (drainScheduled) return;
  drainScheduled = true;
  requestIdleCallback(drain, { timeout: 1000 });
}

function drain(deadline: IdleDeadline) {
  drainScheduled = false;
  // Always process at least one, so a busy page still makes progress.
  do {
    const capture = pending.shift();
    if (!capture) return;
    try {
      publish(capture);
    } catch (err) {
      console.warn("[wa-scripts] message capture failed", err);
    }
  } while (deadline.timeRemaining() > 2);
  if (pending.length) scheduleDrain();
}

function publish({ decryptArgs, plaintext, stanza }: Capture) {
  const decodedResult = window
    .require("decodeProtobuf")
    .decodeProtobuf(
      window.require("WAWebProtobufsE2E.pb").MessageSpec,
      window.require("WACryptoPkcs7").unpadPkcs7(plaintext),
    );

  const { user, server, _serialized } = decryptArgs.from as {
    user: string;
    server: string;
    _serialized: string;
  };
  const payload = decryptArgs.parsedMsgPayload;

  const msgInfo = payload?.msgInfo;


  const fullMessage = {
    contactName: msgInfo.pushname ? msgInfo.pushname : tryGetContactName(user + "@" + server),
    fullJid: _serialized,
    result: decodedResult,
    tags: stanza?.content || [],
    msgInfo,
    bizInfo: payload?.bizInfo,
  };

  /// message contains buffers that are not serializable, so we remove them before sending the message to the popup
  window.postMessage(
    { type: "message", data: removeBuffers(fullMessage) },
    window.location.origin,
  );
}

export function installDecryptHook(): boolean {
  console.log("[wa-scripts] installing decrypt hook");
  if (installed) return true;
  const ok = injectToFunction(
    { module: "WAWebMsgProcessingDecryptEnc", function: "decryptEnc" },
    async (orig, ...args: any[]) => {
      const result = await orig(...args);
      try {
        const decryptArgs = args[0];
        const externalId = decryptArgs?.parsedMsgPayload?.msgInfo?.externalId;
        pending.push({
          decryptArgs,
          // Copied because WhatsApp may reuse the buffer before we get to it.
          plaintext: new Uint8Array(result).slice(),
          stanza: messagesStanzas.get(externalId),
        });
        scheduleDrain();
      } catch (err) {
        console.warn("[wa-scripts] message capture failed", err);
      }
      return result;
    },
  );
  if (ok) {
    installed = true;
    console.info("[wa-scripts] decrypt hook installed");
  }
  return ok;
}

export function installStanzaHook(): boolean {
  console.log("[wa-scripts] installing stanza hook");
  if (stanzaInstalled) return true;
  const ok = injectToFunction(
    { module: "WAWap", function: "decodeDecompressedStanza" },
    // Must stay synchronous: WhatsApp uses the returned node right away.
    (orig, ...args: any[]) => {
      const result = orig(...args);
      try {
        if (result.tag !== "message") return result;

        const msgId = result?.attrs?.id;

        if (msgId) {
          messagesStanzas.set(msgId, result);
          if (messagesStanzas.size > MAX_STANZAS) {
            messagesStanzas.delete(messagesStanzas.keys().next().value!);
          }
        }
      } catch (err) {
        console.warn("[wa-scripts] stanza capture failed", err);
      }

      return result;
    },
  );
  if (ok) {
    stanzaInstalled = true;
    console.info("[wa-scripts] stanza hook installed");
  }
  return ok;
}

function tryGetContactName(lid: string): string | undefined {
  try {
    const wid = window.require("WAWebWidFactory").createUserLidOrThrow(lid);
    const contact = window
      .require("WAWebContactCollection")
      .ContactCollection.get(wid);
    const name = contact
      ? window
          .require("WAWebFrontendContactGetters")
          .getUserDisplayNameForLid(contact)
      : undefined;

    return name;
  } catch {
    return undefined;
  }
}

//  When try parseing the message, we can get some buffers that are not serializable, so we remove them before sending the message to the popup
function removeBuffers(obj: any): any {
  if (obj === null || obj === undefined) {
    return obj;
  }

  // Must come before the generic object branch, which would expand every byte into a key.
  if (obj instanceof ArrayBuffer || obj instanceof Uint8Array) {
    return "Removed Buffer"; // or return null, or some placeholder value
  }

  if (Array.isArray(obj)) {
    return obj.map(removeBuffers);
  }

  if (typeof obj === "object") {
    return Object.fromEntries(
      Object.entries(obj).map(([key, value]) => [key, removeBuffers(value)]),
    );
  }

  return obj;
}
