import { useEffect, useLayoutEffect, useState } from "react";
import { useBackgroundMode } from "../../background/background-mode-core";
import {
  ensurePlanetAtlasesLoading,
  getLoadedPlanetAtlases,
  subscribePlanetAtlases,
} from "./planet-atlas-cache";

export type PlanetAppearance = "fade" | "frozen" | "ready";

export function useScenePlanetAtlases() {
  const { isInitialRevealComplete, phase } = useBackgroundMode();
  const [atlasMap, setAtlasMap] = useState(getLoadedPlanetAtlases);

  // Keep the initial starfield lightweight. Once started, loading continues
  // independently of which renderer is visible.
  useEffect(() => {
    if (isInitialRevealComplete) ensurePlanetAtlasesLoading();
  }, [isInitialRevealComplete]);

  // Hold each side of the wipe steady. While fully covered, the destination
  // can safely catch up with the cache and draw those planets at full opacity.
  const live =
    isInitialRevealComplete && (phase === "idle" || phase === "covered");
  useLayoutEffect(() => {
    if (live) return subscribePlanetAtlases(setAtlasMap);
  }, [live]);

  const appearance: PlanetAppearance =
    phase === "covering"
      ? "frozen"
      : isInitialRevealComplete && phase !== "idle"
        ? "ready"
        : "fade";
  return { atlasMap, appearance };
}
