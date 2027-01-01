import type { TerminalContext } from "../modal.types";

export const RESUME_TERMINAL_CONTEXT: TerminalContext = {
  directory: "repos/resume",
  branch: "main",
  gitState: ["modified"],
};

export const RESUME_SPRITE = {
  atlasKey: "astroid-5",
  imagePath: "/rotating-planet-spritesheets/astroid/astroid-5.webp",
  jsonPath: "/rotating-planet-spritesheets/astroid/astroid-5.json",
  columns: 34,
  rows: 18,
} as const;

export const RESUME_DRIVE_ID = "1bkKTMwEYLVcM8fSbjhZK1tF-J43WB643";
