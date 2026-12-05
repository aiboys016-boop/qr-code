// Demo patch: cookie-less session fallback for embedded previews.
// Stores the session token the backend sends in X-Session-Token and attaches
// it as "Authorization: Bearer" on every same-origin /api request.
const KEY = "nodedr_session_token";
let memToken: string | null = null;

function readToken(): string | null {
  if (memToken) return memToken;
  try { memToken = window.localStorage.getItem(KEY); } catch { /* storage blocked */ }
  if (!memToken) { try { memToken = window.sessionStorage.getItem(KEY); } catch { /* blocked */ } }
  return memToken;
}
function writeToken(t: string | null) {
  memToken = t;
  for (const s of ["localStorage", "sessionStorage"] as const) {
    try { if (t) window[s].setItem(KEY, t); else window[s].removeItem(KEY); } catch { /* blocked */ }
  }
}

function isApi(input: RequestInfo | URL): boolean {
  try {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const u = new URL(raw, window.location.href);
    return u.origin === window.location.origin && u.pathname.startsWith("/api/");
  } catch { return false; }
}

if (typeof window !== "undefined" && !(window as unknown as { __sessPatched?: boolean }).__sessPatched) {
  (window as unknown as { __sessPatched?: boolean }).__sessPatched = true;
  const orig = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!isApi(input)) return orig(input, init);
    const token = readToken();
    let nextInit = init;
    if (token) {
      const h = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
      if (!h.has("Authorization")) h.set("Authorization", `Bearer ${token}`);
      nextInit = { ...init, headers: h };
    }
    const res = await orig(input, nextInit);
    const t = res.headers.get("X-Session-Token");
    if (t) writeToken(t);
    if (res.headers.get("X-Session-Clear")) writeToken(null);
    return res;
  };
}

export {};
