import { io } from "socket.io-client";

const URL = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";

function readClientToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("saisie_pro_token") || localStorage.getItem("token");
}

function readClientEmail(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem("saisie_pro_user") || localStorage.getItem("simplify_user");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.email) return String(parsed.email).trim().toLowerCase();
    }
  } catch {}
  return null;
}

export const socket = io(URL, {
  autoConnect: false,
  reconnection: true,
  reconnectionAttempts: 10,
  reconnectionDelay: 1000,
  auth: (cb) => {
    const token = readClientToken();
    cb({ token });
  }
});

export function syncSocketUserRoom(email?: string | null, token?: string | null) {
  const effectiveToken = token || readClientToken();
  const effectiveEmail = (email || readClientEmail() || "").trim().toLowerCase();
  if (!socket.connected) {
    socket.connect();
  }
  if (effectiveToken || effectiveEmail) {
    socket.emit("join-user-sync", { token: effectiveToken || undefined, email: effectiveEmail || undefined });
  }
}

if (typeof window !== "undefined") {
  socket.on("connect", () => {
    const token = readClientToken();
    const email = readClientEmail();
    if (token || email) {
      socket.emit("join-user-sync", { token: token || undefined, email: email || undefined });
    }
  });
}
