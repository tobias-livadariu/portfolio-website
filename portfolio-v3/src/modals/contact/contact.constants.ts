import type { TerminalContext } from "../modal.types";

export const CONTACT_TERMINAL_CONTEXT: TerminalContext = {
  directory: "repos/reach-out",
  branch: "main",
};

export const CONTACT_SPRITE = {
  atlasKey: "ice-world-1",
  imagePath: "/rotating-planet-spritesheets/ice-world/ice-world-1.webp",
  jsonPath: "/rotating-planet-spritesheets/ice-world/ice-world-1.json",
  columns: 34,
  rows: 18,
} as const;
