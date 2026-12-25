import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/globals.css";

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Root container #root not found");
}

const isWallpaperWindow =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("window") === "wallpaper";

const root = createRoot(rootEl);

async function mount() {
  if (isWallpaperWindow) {
    const { default: WallpaperWindowApp } = await import(
      "./WallpaperWindowApp"
    );
    root.render(
      <StrictMode>
        <WallpaperWindowApp />
      </StrictMode>,
    );
  } else {
    const { default: App } = await import("./App");
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  }
}

void mount();
