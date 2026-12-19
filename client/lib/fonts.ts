import { Fraunces } from "next/font/google";

// Display serif for restaurant names, section titles and the DineMitra landing page.
// One weight, latin only, self-hosted by next/font (no Google request at runtime).
export const display = Fraunces({ subsets: ["latin"], weight: ["600"], variable: "--font-display", display: "swap" });
