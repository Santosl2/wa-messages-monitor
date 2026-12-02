import {
  StrictMode,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { storage } from "@/storage";
import { removeUnusedFields } from "@/utils/removeFields";

type MessageData = {
  contactName: string;
  fullJid: string;
  msgInfo: any;
  bizInfo: any;
  tags: any;
  result: any;
};

const PAGE_SIZE_OPTIONS = [5, 10, 20];

const SECTIONS = [
  { field: "result", label: "Resultado" },
  { field: "tags", label: "Tags" },
  { field: "bizInfo", label: "Biz Info" },
  { field: "msgInfo", label: "Msg Info" },
] as const;

const isEmpty = (value: unknown) =>
  value === null ||
  value === undefined ||
  (typeof value === "object" && Object.keys(value).length === 0);

const toJson = (value: any) =>
  JSON.stringify(
    typeof value === "object" && value !== null
      ? removeUnusedFields(value)
      : value,
    null,
    2,
  );

function getMessageType(result: any): string {
  const keys = Object.keys(result ?? {}).filter(
    (key) => !key.startsWith("$$") && !isEmpty(result[key]),
  );
  return (
    keys.find((key) => key !== "messageContextInfo") ??
    keys[0] ??
    "Sem conteúdo"
  );
}

function getPreview(result: any): string | undefined {
  const text =
    result?.conversation ||
    result?.extendedTextMessage?.text ||
    result?.imageMessage?.caption ||
    result?.videoMessage?.caption ||
    result?.documentMessage?.caption;
  return typeof text === "string" ? text : undefined;
}

function getTime(msgInfo: any): string | undefined {
  const seconds = Number(msgInfo?.ts);
  if (!seconds) return undefined;
  return new Date(seconds * 1000).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// New messages are prepended, so indexes shift. Number repeated ids from the oldest up so
// each message keeps its key (and stays open) when another one arrives.
function withStableKeys(messages: MessageData[]): [string, MessageData][] {
  const seen = new Map<string, number>();
  return [...messages]
    .reverse()
    .map((message): [string, MessageData] => {
      const id = String(message.msgInfo?.externalId ?? message.fullJid);
      const count = seen.get(id) ?? 0;
      seen.set(id, count + 1);
      return [`${id}#${count}`, message];
    })
    .reverse();
}

function CopyButton({
  getText,
  label = "Copiar",
  title,
}: {
  getText: () => string;
  label?: string;
  title: string;
}) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (status === "idle") return;
    const timer = setTimeout(() => setStatus("idle"), 1500);
    return () => clearTimeout(timer);
  }, [status]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(getText());
      setStatus("copied");
    } catch (error) {
      console.error("Error copying:", error);
      setStatus("failed");
    }
  };

  return (
    <button
      type="button"
      className="copy-button"
      data-status={status}
      title={title}
      aria-label={status === "idle" ? title : undefined}
      onClick={handleCopy}
    >
      <span aria-live="polite">
        {status === "copied"
          ? "Copiado"
          : status === "failed"
            ? "Não copiou"
            : label}
      </span>
    </button>
  );
}

const JSON_TOKEN =
  /("(?:\\.|[^"\\])*")(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;

function JsonView({ json }: { json: string }) {
  const parts = useMemo(() => {
    const nodes: ReactNode[] = [];
    let last = 0;
    for (const match of json.matchAll(JSON_TOKEN)) {
      const [token, text, colon] = match;
      const kind = text ? (colon ? "key" : "string") : "literal";
      const value = text ?? token;
      nodes.push(json.slice(last, match.index));
      nodes.push(
        <span key={match.index} className={`json-${kind}`}>
          {value}
        </span>,
      );
      last = match.index + value.length;
    }
    nodes.push(json.slice(last));
    return nodes;
  }, [json]);

  return (
    <pre className="json" tabIndex={0}>
      {parts}
    </pre>
  );
}

function Section({
  label,
  value,
  defaultOpen,
}: {
  label: string;
  value: unknown;
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const json = useMemo(() => (isEmpty(value) ? null : toJson(value)), [value]);

  if (json === null) {
    return (
      <div className="section section-empty">
        <span className="section-title">{label}</span>
        <span>Vazio</span>
      </div>
    );
  }

  return (
    <div className="section">
      <div className="section-head">
        <button
          type="button"
          className="section-toggle"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <span className="chevron" aria-hidden="true" />
          <span className="section-title">{label}</span>
        </button>
        <CopyButton getText={() => json} title={`Copiar ${label}`} />
      </div>
      {open && <JsonView json={json} />}
    </div>
  );
}

function MessageItem({ message }: { message: MessageData }) {
  const [open, setOpen] = useState(false);
  const name = message.contactName || "Sem nome";
  const type = getMessageType(message.result);
  const preview = getPreview(message.result);
  const time = getTime(message.msgInfo);

  return (
    <li className="message" data-open={open}>
      <button
        type="button"
        className="message-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="chevron" aria-hidden="true" />
        <span className="message-summary">
          <span className="message-top">
            <span className="message-name">{name}</span>
            {time && <time className="message-time">{time}</time>}
          </span>
          {preview && <span className="message-preview">{preview}</span>}
          <span className="message-type">{type}</span>
        </span>
      </button>

      <div className="message-actions">
        <span className="message-jid" title={message.fullJid}>
          {message.fullJid}
        </span>
        <CopyButton
          getText={() => message.fullJid}
          label="Copiar JID"
          title={`Copiar JID de ${name}`}
        />
        <CopyButton
          getText={() => toJson(message)}
          label="Copiar tudo"
          title={`Copiar mensagem completa de ${name}`}
        />
      </div>

      {open && (
        <div className="sections">
          {SECTIONS.map(({ field, label }) => (
            <Section
              key={field}
              label={label}
              value={message[field]}
              defaultOpen={field === "result"}
            />
          ))}
        </div>
      )}
    </li>
  );
}

function ClearHistoryButton({ onClear }: { onClear: () => void }) {
  const handleClear = () => {
    if (
      window.confirm("Tem certeza que deseja limpar o histórico de mensagens?")
    ) {
      onClear();
    }
  };

  return (
    <button className="clear-button" onClick={handleClear}>
      Limpar histórico
    </button>
  );
}

function PopupApp() {
  const [isLoading, setIsLoading] = useState(true);
  const [data, setData] = useState<{
    [key: string]: MessageData;
  } | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE_OPTIONS[1]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const response = (await storage.local.get("messages")) as {
          messages?: {
            [key: string]: MessageData;
          };
        };

        setData(response.messages ?? {});
      } catch (error) {
        console.error("Error fetching data:", error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, []);

  useEffect(() => {
    const listener = (changes: {
      [key: string]: chrome.storage.StorageChange;
    }) => {
      if (changes.messages) {
        setData(changes.messages.newValue ?? {});
      }
    };

    chrome.storage.onChanged.addListener(listener);

    return () => {
      chrome.storage.onChanged.removeListener(listener);
    };
  }, []);

  const allMessages = useMemo(
    () => withStableKeys(Object.values(data ?? {})),
    [data],
  );
  const totalItems = allMessages.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const currentPageStart = (page - 1) * pageSize;
  const paginatedMessages = allMessages.slice(
    currentPageStart,
    currentPageStart + pageSize,
  );

  useEffect(() => {
    setPage((current) => Math.min(current, totalPages));
  }, [totalPages]);

  const handlePreviousPage = () => {
    setPage((previousPage) => Math.max(1, previousPage - 1));
  };

  const handleNextPage = () => {
    setPage((previousPage) => Math.min(totalPages, previousPage + 1));
  };

  const handleClear = useCallback(() => {
    storage.local.clear();
  }, []);

  return (
    <div className="container">
      <header className="header">
        <div>
          <h1>Mensagens</h1>
          <span className="counter">
            {totalItems} {totalItems === 1 ? "registro" : "registros"}
          </span>
        </div>
        {totalItems > 0 && <ClearHistoryButton onClear={handleClear} />}
      </header>

      {isLoading ? (
        <p className="state">Carregando dados...</p>
      ) : totalItems > 0 ? (
        <>
          <ul className="messages">
            {paginatedMessages.map(([key, message]) => (
              <MessageItem key={key} message={message} />
            ))}
          </ul>

          <div className="pagination">
            <div className="page-size">
              <label htmlFor="page-size">Por página</label>
              <select
                id="page-size"
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setPage(1);
                }}
              >
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </div>

            <div className="page-controls">
              <button
                className="page-button"
                onClick={handlePreviousPage}
                disabled={page === 1}
              >
                Anterior
              </button>
              <span>
                Página {page} de {totalPages}
              </span>
              <button
                className="page-button"
                onClick={handleNextPage}
                disabled={page === totalPages}
              >
                Próxima
              </button>
            </div>
          </div>
        </>
      ) : (
        <p className="state">Nenhuma mensagem ainda. Deixe o WhatsApp Web aberto: as próximas recebidas aparecem aqui.</p>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PopupApp />
  </StrictMode>,
);
