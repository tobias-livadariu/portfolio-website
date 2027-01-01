import type { TerminalContext } from "../modal.types";

export const ABOUT_TERMINAL_CONTEXT: TerminalContext = {
  directory: "repos/all-about-me",
  branch: "main",
  gitState: ["modified", "untracked"],
};

export const ABOUT_SPRITE = {
  atlasKey: "islands-1",
  imagePath: "/rotating-planet-spritesheets/islands/islands-1.webp",
  jsonPath: "/rotating-planet-spritesheets/islands/islands-1.json",
  columns: 34,
  rows: 18,
} as const;
