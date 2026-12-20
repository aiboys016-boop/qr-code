import { preload } from "react-dom";

// The guest menu is rendered in the browser, so its data request used to start only after all the
// JavaScript had downloaded and run (~2.7 s on a slow 4G phone). Preloading it from the HTML starts
// the request immediately; the page's own fetch("/api/public/menu") then picks up that response.
export default function MenuLayout({ children }: { children: React.ReactNode }) {
  preload("/api/public/menu", { as: "fetch", crossOrigin: "anonymous" });
  return children;
}
