import type { TerminalContext } from "../modal.types";

export const PORTFOLIO_TERMINAL_CONTEXT: TerminalContext = {
  directory: "repos/my-portfolio",
  branch: "main",
  gitState: ["staged"],
};

export const PORTFOLIO_SPRITE = {
  atlasKey: "terran-wet-1",
  imagePath: "/rotating-planet-spritesheets/terran-wet/terran-wet-1.webp",
  jsonPath: "/rotating-planet-spritesheets/terran-wet/terran-wet-1.json",
  columns: 34,
  rows: 18,
} as const;
