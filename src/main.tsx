import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/globals.css";
import App from "./App";
import WallpaperWindowApp from "./WallpaperWindowApp";

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Root container #root not found");
}

const isWallpaperWindow =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("window") === "wallpaper";

createRoot(rootEl).render(
  <StrictMode>{isWallpaperWindow ? <WallpaperWindowApp /> : <App />}</StrictMode>,
);
