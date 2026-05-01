import { useState, useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { LogicalSize } from "@tauri-apps/api/dpi";
import { openUrl } from "@tauri-apps/plugin-opener";
import "./App.css";

interface PortInfo {
  port: number;
  pid: number;
  name: string;
}

type PortCategory = "db" | "devserver" | "backend" | "tool";

const PORT_META: Record<number, { hint: string; category: PortCategory }> = {
  1420: { hint: "Tauri", category: "devserver" },
  3000: { hint: "React / Next.js", category: "devserver" },
  3001: { hint: "React alt", category: "devserver" },
  3002: { hint: "React alt", category: "devserver" },
  3003: { hint: "React alt", category: "devserver" },
  3306: { hint: "MySQL", category: "db" },
  4000: { hint: "GraphQL", category: "backend" },
  4200: { hint: "Angular", category: "devserver" },
  4321: { hint: "Astro", category: "devserver" },
  5000: { hint: "Flask / Express", category: "backend" },
  5173: { hint: "Vite", category: "devserver" },
  5432: { hint: "PostgreSQL", category: "db" },
  6379: { hint: "Redis", category: "db" },
  8000: { hint: "Django / FastAPI", category: "backend" },
  8080: { hint: "HTTP alt", category: "backend" },
  8081: { hint: "HTTP alt", category: "backend" },
  8888: { hint: "Jupyter", category: "tool" },
  9000: { hint: "PHP / misc", category: "backend" },
  9090: { hint: "Prometheus", category: "tool" },
  9229: { hint: "Node debugger", category: "tool" },
  27017: { hint: "MongoDB", category: "db" },
};

const PROCESS_LABELS: Record<string, string> = {
  node: "Node.js",
  python: "Python",
  python3: "Python",
  ruby: "Ruby",
  java: "Java",
  postgres: "PostgreSQL",
  mysqld: "MySQL",
  mongod: "MongoDB",
  redis: "Redis",
  deno: "Deno",
  bun: "Bun",
  go: "Go",
};

const HEADER_H = 44;
const FOOTER_H = 34;
const ITEM_H = 54;
const EMPTY_H = 140;
const LIST_PADDING = 8;
const MIN_H = 220;
const MAX_H = 600;

function calcWindowHeight(count: number): number {
  if (count === 0) return Math.max(MIN_H, HEADER_H + EMPTY_H + FOOTER_H);
  const listH = count * ITEM_H + LIST_PADDING;
  return Math.min(MAX_H, Math.max(MIN_H, HEADER_H + listH + FOOTER_H));
}

function getProcessLabel(raw: string): string {
  const lower = raw.toLowerCase();
  for (const [key, label] of Object.entries(PROCESS_LABELS)) {
    if (lower.includes(key)) return label;
  }
  return raw;
}

export default function App() {
  const [ports, setPorts] = useState<PortInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [killing, setKilling] = useState<Set<number>>(new Set());
  const [fading, setFading] = useState<Set<number>>(new Set());
  const [updatedAt, setUpdatedAt] = useState(Date.now());

  const fetchPorts = useCallback(async () => {
    try {
      const result = await invoke<PortInfo[]>("get_active_ports");
      setPorts(result);
      setUpdatedAt(Date.now());
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPorts();
    const id = setInterval(fetchPorts, 3000);
    return () => clearInterval(id);
  }, [fetchPorts]);

  // Resize window to fit content
  useEffect(() => {
    if (loading) return;
    const h = calcWindowHeight(ports.length);
    getCurrentWindow().setSize(new LogicalSize(360, h));
  }, [ports.length, loading]);

  const killOne = async (pid: number, port: number) => {
    setKilling((prev) => new Set(prev).add(port));
    try {
      await invoke("kill_port", { pid });
      setFading((prev) => new Set(prev).add(port));
      setTimeout(() => {
        setPorts((prev) => prev.filter((p) => p.port !== port));
        setFading((prev) => {
          const n = new Set(prev);
          n.delete(port);
          return n;
        });
      }, 350);
    } catch (e) {
      console.error(e);
    } finally {
      setKilling((prev) => {
        const n = new Set(prev);
        n.delete(port);
        return n;
      });
    }
  };

  const killAll = async () => {
    for (const p of ports) {
      setKilling((prev) => new Set(prev).add(p.port));
    }
    await Promise.allSettled(
      ports.map(({ pid, port }) =>
        invoke("kill_port", { pid })
          .then(() => {
            setFading((prev) => new Set(prev).add(port));
          })
          .catch(console.error)
      )
    );
    setTimeout(() => {
      setPorts([]);
      setFading(new Set());
      setKilling(new Set());
    }, 400);
  };

  const openInBrowser = (port: number) => {
    openUrl(`http://localhost:${port}`).catch(console.error);
  };

  const secondsAgo = Math.floor((Date.now() - updatedAt) / 1000);
  const refreshLabel = secondsAgo < 2 ? "just now" : `${secondsAgo}s ago`;

  return (
    <div className="app">
      <header>
        <div className="header-left">
          <span className="header-dot" />
          <span className="header-title">Dev Ports</span>
        </div>
        <div className="header-actions">
          {ports.length >= 2 && (
            <button className="kill-all-btn" onClick={killAll} title="Kill all">
              Kill All
            </button>
          )}
          <button className="icon-btn" onClick={fetchPorts} title="Refresh">
            ↻
          </button>
        </div>
      </header>

      <div className="content">
        {loading ? (
          <div className="state-view">
            <span className="state-icon spin">↻</span>
            <span className="state-text">Scanning ports…</span>
          </div>
        ) : ports.length === 0 ? (
          <div className="state-view">
            <span className="state-icon">✓</span>
            <span className="state-text">All clear</span>
            <span className="state-sub">No dev ports in use</span>
          </div>
        ) : (
          <ul className="port-list">
            {ports.map((p) => {
              const meta = PORT_META[p.port];
              const category = meta?.category ?? "backend";
              const hint = meta?.hint ?? "";
              const isKilling = killing.has(p.port);
              const isFading = fading.has(p.port);

              return (
                <li
                  key={p.port}
                  className={`port-item ${isFading ? "fading" : ""}`}
                  onClick={() => openInBrowser(p.port)}
                  title={`Open http://localhost:${p.port}`}
                >
                  <span className={`category-dot cat-${category}`} />
                  <div className="port-info">
                    <div className="port-row">
                      <code className="port-num">:{p.port}</code>
                      {hint && <span className="port-hint">{hint}</span>}
                    </div>
                    <div className="meta-row">
                      <span className="proc-name">
                        {getProcessLabel(p.name)}
                      </span>
                      <span className="pid-label">PID {p.pid}</span>
                    </div>
                  </div>
                  <button
                    className={`kill-btn ${isKilling ? "busy" : ""}`}
                    disabled={isKilling || isFading}
                    onClick={(e) => { e.stopPropagation(); killOne(p.pid, p.port); }}
                    title={`Kill PID ${p.pid}`}
                  >
                    {isKilling ? "…" : "✕"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <footer>
        <div className="footer-legend">
          <span className="legend-item">
            <span className="legend-dot cat-devserver" /> Server
          </span>
          <span className="legend-item">
            <span className="legend-dot cat-db" /> DB
          </span>
          <span className="legend-item">
            <span className="legend-dot cat-backend" /> API
          </span>
          <span className="legend-item">
            <span className="legend-dot cat-tool" /> Tool
          </span>
        </div>
        <span className="footer-time">{refreshLabel}</span>
      </footer>
    </div>
  );
}
