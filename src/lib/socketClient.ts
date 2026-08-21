import { io } from "socket.io-client";

// In development, the Vite proxy might not handle websockets well if not configured,
// but our server.ts runs on port 3000 and socket.io handles the path.
const URL = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";

export const socket = io(URL, {
  autoConnect: false,
});
