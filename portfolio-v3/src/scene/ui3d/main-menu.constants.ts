import { COLOR_PALETTE_STR } from "../../theme/colors";
import type { BackgroundMode } from "../../background/background-mode-core";
import { CAMERA_POINTER_SHIFT, CAMERA_PROPS } from "../canvas.constants";

// Copy shown in the stacked title above the navigation menu.
export const TITLE_TEXT = {
  intro: "Hey, I'm",
  firstName: "Tobias",
  lastName: "Livadariu",
} as const;

// Navigation entries rendered in order. The key is the stable programmatic id;
// the label is the visible text in the 3D menu.
export const NAV_ITEMS = [
  { key: "about", label: "About" },
  { key: "resume", label: "Resume" },
  { key: "portfolio", label: "Portfolio" },
  { key: "contactMe", label: "Contact Me" },
] as const;

// Horizontal bounds for the separator rows. Keeping this separate from vertical
// spacing means you can widen/narrow the menu without touching row positions.
const LAYOUT_WIDTH = {
  leftX: 0,
  rightX: 1.78,
  centerX: 0.89,
} as const;

// Geometry and material values for the block-built nav arrows. columnCount and
// rowCount must match the BlockyArrow pattern so arrow offsets and hitboxes use
// the actual visual center/size.
export const ARROW_GEOMETRY = {
  blockSize: 0.018,
  columnCount: 8,
  rowCount: 7,
  depth: 0.045,
  leftArrowMargin: 0.0635,
  rightArrowMargin: 0.042,
} as const;

// Shared material settings for title and nav text. The front material is the
// brighter face color; the side material is darker/emissive so extrusion reads
// as dimensional instead of flat.
export const TEXT_MATERIAL = {
  frontColor: COLOR_PALETTE_STR.campfire,
  frontEmissive: COLOR_PALETTE_STR.campfire,
  frontEmissiveIntensity: 0.34,
  frontRoughness: 0.9,
  sideColor: COLOR_PALETTE_STR.campfireDark,
  sideEmissive: COLOR_PALETTE_STR.campfireDark,
  sideEmissiveIntensity: 0.8,
  sideRoughness: 0.95,
  hoveredFrontColor: COLOR_PALETTE_STR.campfireAsh,
  hoveredFrontEmissive: COLOR_PALETTE_STR.campfireAsh,
  hoveredFrontEmissiveIntensity: 0.14,
  hoveredFrontRoughness: 0.9,
  hoveredSideColor: COLOR_PALETTE_STR.campfireAshDark,
  hoveredSideEmissive: COLOR_PALETTE_STR.campfireAshDark,
  hoveredSideEmissiveIntensity: 0.32,
  hoveredSideRoughness: 0.95,
  metalness: 0,
} as const;

// ASCII discards gradients into glyph-density bands. A lighter warm amber
// gives UI faces enough luminance separation to survive quantization, while
// the darker burnt-orange sides preserve the original extruded depth. The
// warm hue also stays distinct from the scene's cooler cyan/green planets.
export const ASCII_UI_MATERIAL = {
  enabled: true,
  text: {
    enabled: true,
    front: {
      color: "#ffbd73",
      emissive: "#ff9d52",
      emissiveIntensity: 1.25,
      roughness: 0.86,
    },
    side: {
      color: "#b84f32",
      emissive: "#9f3f2d",
      emissiveIntensity: 0.92,
      roughness: 0.92,
    },
    hoveredFront: {
      color: "#fff0c7",
      emissive: "#ffd08a",
      emissiveIntensity: 1.72,
      roughness: 0.82,
    },
    hoveredSide: {
      color: "#f19a68",
      emissive: "#df764d",
      emissiveIntensity: 1.28,
      roughness: 0.88,
    },
  },
  arrows: {
    enabled: true,
    front: {
      color: "#fff3d4",
      emissive: "#ffd58f",
      emissiveIntensity: 1.82,
      roughness: 0.8,
    },
    side: {
      color: "#f2a06d",
      emissive: "#e47a50",
      emissiveIntensity: 1.34,
      roughness: 0.87,
    },
  },
  separators: {
    enabled: true,
    front: {
      color: "#ffd69a",
      emissive: "#ffb765",
      emissiveIntensity: 1.18,
      roughness: 0.86,
    },
    side: {
      color: "#b95b3d",
      emissive: "#a54832",
      emissiveIntensity: 0.84,
      roughness: 0.92,
    },
  },
} as const;

/**
 * Per-renderer controls for the cell-shaded matte surrounding the 3D UI.
 *
 * `radiusPx` is the primary thickness knob. `expandedMaskEnd` controls the
 * transition at its outer edge: lower values produce a harder, more solid edge;
 * higher values produce a softer edge. Both values are screen-space values, so
 * changing camera projection or menu scale does not change their appearance.
 */
export const UI_HALO_MODE_TUNING = {
  "3d": {
    radiusPx: 4,
    expandedMaskEnd: 0.24,
  },
  "2d": {
    radiusPx: 4,
    expandedMaskEnd: 0.24,
  },
  ascii: {
    radiusPx: 4,
    expandedMaskEnd: 0.24,
  },
} as const satisfies Record<
  BackgroundMode,
  { expandedMaskEnd: number; radiusPx: number }
>;

// Screen-space readability halo for the 3D UI. The postprocess pass renders the
// moving scene without this root, builds a UI-only mask, expands that mask in
// pixel space, composites a dark ember matte, then draws the real UI on top.
// This keeps the glyph edge owned by the real Text3D render instead of by a
// thresholded mask cutout.
export const UI_HALO = {
  /* Frame priority of the halo composite. Anything that has to observe the
     painted UI — the startup cover's readiness signal — must run behind it. */
  renderPriority: 1,
  rootName: "ui-halo-root",
  skipUserDataKey: "skipUiHalo",
  // Optional per-renderable scale for the source radius. Separator dots use it
  // so tiny cubes do not receive the same halo radius as the largest cubes.
  radiusScaleUserDataKey: "uiHaloRadiusScale",
  color: COLOR_PALETTE_STR.emberShadow,
  backgroundColor: COLOR_PALETTE_STR.background,
  // Strength of the matte color over the expanded mask.
  opacity: 1,
  sceneClearColor: COLOR_PALETTE_STR.background,
  sceneClearAlpha: 1,
  // Lower values are cheaper and softer/blockier; higher values are sharper.
  resolutionScale: 1,
  // MSAA samples for the UI mask render target.
  multisampleCount: 4,
  // Compile-time shader loop cap. Keep this >= every mode's radiusPx multiplied
  // by resolutionScale.
  maxSampleRadiusPx: 8,
  /* The halo is only searched for inside the masked objects' screen
     rectangle, grown by the halo radius plus this many mask pixels. The extra
     margin absorbs multisample and filtering spill at the mask's edge. */
  boundsPaddingPx: 6,
  // Beginning of the expanded halo edge shared by all render modes.
  expandedMaskStart: 0.01,
  outputAlpha: 1,
  // The red channel carries mask coverage. The mask pass overwrites green with
  // each object's radius scale so the composite shader can vary dilation.
  maskColor: COLOR_PALETTE_STR.white,
  maskClearColor: COLOR_PALETTE_STR.black,
  maskClearAlpha: 0,
  // Smooths postprocess composite edges before OutputPass; disable for raw
  // halo diagnostics or perf comparisons.
  smaaEnabled: true,
} as const;

// Invisible pointer target around each nav row. R3F events are raycast-based, so
// Text3D glyphs are awkward to hit directly; this box gives every row a stable
// clickable area while remaining visually hidden.
export const NAV_HITBOX = {
  paddingX: 0.01,
  paddingY: 0.035,
  depth: 0.08,
} as const;

// Geometry dimensions for all 3D text meshes. Size controls glyph height in
// world units, height controls extrusion depth, and bevel values create the
// small blocky side highlight without rounding the pixel forms too much.
export const TEXT_GEOMETRY = {
  introSize: 0.11,
  nameSize: 0.135,
  navItemSize: 0.12,
  height: 0.045,
  bevelSize: 0.002,
  bevelThickness: 0.003,
} as const;

// Vertical spacing model for the menu. Each value is the downward distance from
// one element's center line to the next element's center line. Adjusting one gap
// automatically pushes every following offset down/up when LAYOUT is computed.
const LAYOUT_MARGINS = {
  introToFirstName: 0.232,
  firstNameToLastName: 0.21,
  lastNameToUpperSeparator: 0.0775,
  upperSeparatorToFirstNavItem: 0.18,
  navItemGap: 0.195,
  lastNavItemToLowerSeparator: 0.163,
} as const;

// Stable animation indices for every vertically stacked menu element. These are
// used by the animation hook to decide how many spring-like gaps are above an
// element and therefore how much accumulated Y movement that element receives.
export const MENU_ELEMENT_INDEX = {
  intro: 0,
  firstName: 1,
  lastName: 2,
  upperSeparator: 3,
  about: 4,
  resume: 5,
  portfolio: 6,
  contactMe: 7,
  lowerSeparator: 8,
} as const;

// Periodic idle animation for the menu. The math uses a sine wave, which is the
// idealized motion of a Hooke's-law spring: it starts slow, speeds up around the
// middle, slows at the far end, and repeats smoothly. The static LAYOUT values
// remain the resting pose; these values only add motion around that pose.
export const MENU_ANIMATION = {
  // Master switch for the menu idle motion. Set false when tuning the resting
  // layout so the animated offsets do not influence what you see.
  enabled: true,
  // Seconds for one full out-and-back oscillation. Larger values feel slower
  // and heavier; smaller values feel more energetic.
  periodSeconds: 6.8,
  // Radians in one full sine-wave cycle. This usually should not change; it is
  // exposed here so the oscillator math has no hidden numeric constants.
  fullTurnRadians: Math.PI * 2,
  // The normalized animation range used by clamp/easing math. These usually
  // stay 0 and 1 because they mean "not started" and "fully active".
  normalizedMin: 0,
  normalizedMax: 1,
  // Fades the animation in after page load so the first rendered pose is still
  // the exact static layout. Larger values make the motion appear more gently.
  startupFadeSeconds: 1.2,
  // Startup easing uses progress * progress * (a - b * progress). With a=3 and
  // b=2 it starts gently, reaches full strength smoothly, and avoids a sudden
  // jump when the idle motion first appears.
  startupEaseA: 3,
  startupEaseB: 2,
  // Delay added per gap as the vertical pull travels upward from the bottom.
  // Larger values create a more obvious accordion/tension wave; smaller values
  // make the stack move more like one rigid object.
  verticalPropagationDelaySeconds: 0.055,
  // Uniform vertical spacing multipliers. The first value scales the static
  // LAYOUT_MARGINS center-line gaps; the second value scales the animated
  // verticalMarginAmplitudes. Use this to preserve all ratios while changing
  // either the resting menu height or the accordion intensity.
  verticalMarginScales: [1.05, 1.25],
  // Maximum signed change for each center-line gap. Positive oscillator values
  // expand the gap; negative values compress it. These keys intentionally match
  // LAYOUT_MARGINS so each resting gap has a matching animated amplitude.
  verticalMarginAmplitudes: {
    introToFirstName: 0.008,
    firstNameToLastName: 0.008,
    lastNameToUpperSeparator: 0.01225,
    upperSeparatorToFirstNavItem: 0.012,
    navItem1ToNavItem2: 0.014,
    navItem2ToNavItem3: 0.014,
    navItem3ToNavItem4: 0.014,
    lastNavItemToLowerSeparator: 0.02628,
  },
  // Maximum one-direction Y pull for individual separator cubes. The separator
  // wave uses a 0 -> 1 -> 0 signal, so the dots are straight at rest and only
  // bend toward this signed value during the pull. Negative bends upward;
  // positive bends downward in local menu coordinates.
  separatorWaveAmplitude: -0.025,
} as const;

function nextY(currentY: number, margin: number) {
  return currentY - margin * MENU_ANIMATION.verticalMarginScales[0];
}

const introY = 0;
const firstNameY = nextY(introY, LAYOUT_MARGINS.introToFirstName);
const lastNameY = nextY(firstNameY, LAYOUT_MARGINS.firstNameToLastName);
const upperSeparatorY = nextY(
  lastNameY,
  LAYOUT_MARGINS.lastNameToUpperSeparator,
);
const firstNavItemY = nextY(
  upperSeparatorY,
  LAYOUT_MARGINS.upperSeparatorToFirstNavItem,
);
const secondNavItemY = nextY(firstNavItemY, LAYOUT_MARGINS.navItemGap);
const thirdNavItemY = nextY(secondNavItemY, LAYOUT_MARGINS.navItemGap);
const fourthNavItemY = nextY(thirdNavItemY, LAYOUT_MARGINS.navItemGap);
const lowerSeparatorY = nextY(
  fourthNavItemY,
  LAYOUT_MARGINS.lastNavItemToLowerSeparator,
);

// World-space layout for the complete 3D menu. These values are authored in the
// menu group's local coordinate system, then MainMenu anchors and scales the
// entire group relative to the camera's top-left visible plane.
export const LAYOUT = {
  // Depth plane where the menu lives. This is passed to useTopLeftPosition, so
  // changing it also changes the visible world size used for top-left anchoring.
  z: 0,
  // Trough rotation for the whole menu. The animation starts here and
  // interpolates toward a computed camera-facing peak rotation.
  mainMenuRotation: [0, -0.085, 0],
  // Local point used when computing the camera-facing peak rotation. This aims
  // the menu's visual center at the camera rather than the top-left anchor.
  rotationFocusOffset: [
    LAYOUT_WIDTH.centerX,
    (introY + lowerSeparatorY) / 2,
    0,
  ],
  // Top-left inset from the camera's visible bounds before responsive scaling.
  // Larger values push the menu farther down/right from the viewport edge.
  marginX: 0.12,
  marginY: 0.32,
  // Shared horizontal center line for title and nav text. Separators span from
  // x=0 to x=1.78, so 0.89 is the visual center of the menu column.
  contentCenterX: LAYOUT_WIDTH.centerX,
  // Title line origins. TitleText horizontally centers each Text3D mesh around
  // these x positions, so text length changes do not require manual offsets.
  introOffset: [LAYOUT_WIDTH.centerX, introY, 0],
  firstNameOffset: [LAYOUT_WIDTH.centerX, firstNameY, 0],
  lastNameOffset: [LAYOUT_WIDTH.centerX, lastNameY, 0],
  // Separator endpoints. The dotted-line component interpolates every dot's
  // center between these points, so all dot centers sit on one straight line.
  upperSeparatorStartOffset: [LAYOUT_WIDTH.leftX, upperSeparatorY, 0],
  upperSeparatorEndOffset: [LAYOUT_WIDTH.rightX, upperSeparatorY, 0],
  // Animation index used by the separator component to receive the same
  // accordion Y motion as the rest of the vertically stacked menu.
  upperSeparatorAnimationIndex: MENU_ELEMENT_INDEX.upperSeparator,
  // Row origins for the nav entries. Each row then measures its own text bounds
  // and positions arrows around that measured text.
  navItemOffsets: [
    [LAYOUT_WIDTH.leftX, firstNavItemY, 0],
    [LAYOUT_WIDTH.leftX, secondNavItemY, 0],
    [LAYOUT_WIDTH.leftX, thirdNavItemY, 0],
    [LAYOUT_WIDTH.leftX, fourthNavItemY, 0],
  ],
  lowerSeparatorStartOffset: [LAYOUT_WIDTH.leftX, lowerSeparatorY, 0],
  lowerSeparatorEndOffset: [LAYOUT_WIDTH.rightX, lowerSeparatorY, 0],
  lowerSeparatorAnimationIndex: MENU_ELEMENT_INDEX.lowerSeparator,
  // Smallest cube size at the far left and right ends of each separator.
  separatorMinSegmentSize: 0.007,
  // Largest cube size used through the middle plateau of each separator.
  separatorMaxSegmentSize: 0.018,
  // Number of cubes distributed between the start/end separator points.
  separatorSegmentCount: 48,
  // Fraction of the separator that stays at max size in the center. Increase it
  // for a longer constant middle section; decrease it for a longer taper.
  separatorPlateauRatio: 0.28,
  // Controls how quickly dots grow from the tiny edge size toward max size.
  // Lower than 1 means fast early growth that gently slows down; closer to 1 is
  // more linear and even; higher than 1 starts subtle and grows later.
  separatorGrowthPower: 0.42,
  // Horizontal center for nav labels. MenuText reports real Text3D bounds, and
  // NavItem places arrows around those measured bounds.
  navTextCenterX: LAYOUT_WIDTH.centerX,
} as const;

// Preserve the original proportions on taller screens. On short screens the
// perspective projection needs a larger scale to keep the lettering legible.
export const RESPONSIVE_SCALE = {
  referenceWidth: 1440,
  referenceScale: 1,
  min: 0.83,
  max: 1.15,
  flatWidthRatio: 0.9,
  maxHeightRatio: 0.66,
  // Space for the outside edge of the rotating separators.
  widthAllowance: 1.04,
  edgeGapPx: 10,
  // Viewport-width ratio where trough rotation reaches minTroughRotationScale.
  // For example, 0.26 means widths around 26% of referenceWidth use the maximum
  // mobile trough exaggeration.
  minTroughRotationWidthRatio: 0.26,
  // Rotation multiplier used at minTroughRotationWidthRatio and below.
  minTroughRotationScale: 2,
  // Rotation multiplier used once the viewport reaches referenceWidth.
  maxTroughRotationScale: 1,
} as const;

export const MODE_MENU_LAYOUT = {
  // ASCII is authored as a composition: the menu expands until either its
  // width or height (including these symmetric margins) fills the viewport.
  asciiMarginRatioX: 0.06,
  asciiMarginRatioY: 0.08,
  // Smallest permitted top whitespace in CSS pixels. This prevents the menu
  // from touching the top edge when its fitted horizontal side gap is zero.
  asciiMinimumTopWhitespacePx: 32,
  // Maximum top whitespace as a multiple of the fitted menu's side whitespace.
  // For example, 1.25 makes the top edge 25% larger than either side edge.
  asciiTopWhitespaceSideGapMultiplier: 1.25,
  localWidth: LAYOUT_WIDTH.rightX - LAYOUT_WIDTH.leftX,
  localCenterX: LAYOUT_WIDTH.centerX,
  localLeftX: LAYOUT_WIDTH.leftX,
  // Text rises above its line origin and the lower dots extend below theirs;
  // include both when fitting and centering the composition.
  localTopY: introY + TEXT_GEOMETRY.nameSize,
  localBottomY: lowerSeparatorY - LAYOUT.separatorMaxSegmentSize,
  localHeight:
    introY +
    TEXT_GEOMETRY.nameSize -
    (lowerSeparatorY - LAYOUT.separatorMaxSegmentSize),
  localCenterY:
    (introY +
      TEXT_GEOMETRY.nameSize +
      lowerSeparatorY -
      LAYOUT.separatorMaxSegmentSize) /
    2,
} as const;

/** Flat menu placement and planet clearance. The 3D menu shares its width target. */
export const TWO_DIMENSIONAL_MENU_TUNING = {
  // Viewport widths defining the interpolation range for margins and planet
  // clearance. Values below/above this range use the small/large endpoint.
  responsiveViewportWidthPx: {
    minimum: 375,
    maximum: 1920,
  },
  // Desired menu width as a fraction of viewport width before the pixel clamps
  // and master scale are applied.
  menuWidthRelativeToViewport: 0.275,
  // Absolute pixel-width clamp before scaleMultiplier. These bounds keep the
  // menu readable on phones without letting it dominate ultrawide displays.
  menuWidthPx: {
    minimum: 230,
    maximum: 350,
  },
  // Left gap between the viewport edge and the menu's fitted visual bounds.
  marginLeftPx: {
    minimum: 16,
    maximum: 28,
  },
  // Top gap between the viewport edge and the menu's fitted visual bounds.
  marginTopPx: {
    minimum: 16,
    maximum: 28,
  },
  // Minimum free space retained at the bottom and right when the aspect ratio
  // forces the menu below its desired size.
  minimumTrailingMarginPx: 16,
  // Extra planet-free padding beyond the menu's farthest bottom-right corner.
  planetExclusionPaddingPx: {
    minimum: 24,
    maximum: 32,
  },
  // Master size multiplier applied to the clamped target pixel width.
  scaleMultiplier: 1.2,
} as const;

function clampValue(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function interpolate(start: number, end: number, progress: number) {
  return start + (end - start) * progress;
}

/**
 * Fits the 2D menu in CSS-pixel space, then converts its scale back to the
 * menu's local Three.js units. Keeping this calculation shared with the planet
 * exclusion radius prevents the visual menu and its clear zone from drifting.
 */
export function getTwoDimensionalMenuLayoutPx(
  viewportWidth: number,
  viewportHeight: number,
) {
  const safeViewportWidth = Math.max(1, viewportWidth);
  const safeViewportHeight = Math.max(1, viewportHeight);
  const responsiveRange = TWO_DIMENSIONAL_MENU_TUNING.responsiveViewportWidthPx;
  const responsiveProgress = clampValue(
    (safeViewportWidth - responsiveRange.minimum) /
      Math.max(1, responsiveRange.maximum - responsiveRange.minimum),
    0,
    1,
  );
  const marginLeftPx = interpolate(
    TWO_DIMENSIONAL_MENU_TUNING.marginLeftPx.minimum,
    TWO_DIMENSIONAL_MENU_TUNING.marginLeftPx.maximum,
    responsiveProgress,
  );
  const marginTopPx = interpolate(
    TWO_DIMENSIONAL_MENU_TUNING.marginTopPx.minimum,
    TWO_DIMENSIONAL_MENU_TUNING.marginTopPx.maximum,
    responsiveProgress,
  );
  const planetExclusionPaddingPx = interpolate(
    TWO_DIMENSIONAL_MENU_TUNING.planetExclusionPaddingPx.minimum,
    TWO_DIMENSIONAL_MENU_TUNING.planetExclusionPaddingPx.maximum,
    responsiveProgress,
  );
  const widthClamp = TWO_DIMENSIONAL_MENU_TUNING.menuWidthPx;
  const desiredMenuWidthPx =
    clampValue(
      safeViewportWidth *
        TWO_DIMENSIONAL_MENU_TUNING.menuWidthRelativeToViewport,
      widthClamp.minimum,
      widthClamp.maximum,
    ) * TWO_DIMENSIONAL_MENU_TUNING.scaleMultiplier;
  const availableWidthPx = Math.max(
    1,
    safeViewportWidth -
      marginLeftPx -
      TWO_DIMENSIONAL_MENU_TUNING.minimumTrailingMarginPx,
  );
  const availableHeightPx = Math.max(
    1,
    safeViewportHeight -
      marginTopPx -
      TWO_DIMENSIONAL_MENU_TUNING.minimumTrailingMarginPx,
  );
  const heightLimitedWidthPx =
    availableHeightPx *
    (MODE_MENU_LAYOUT.localWidth / MODE_MENU_LAYOUT.localHeight);
  const menuWidthPx = Math.min(
    desiredMenuWidthPx,
    availableWidthPx,
    heightLimitedWidthPx,
  );
  const menuHeightPx =
    menuWidthPx * (MODE_MENU_LAYOUT.localHeight / MODE_MENU_LAYOUT.localWidth);
  const visibleHeight =
    2 *
    Math.tan((CAMERA_PROPS.fov * Math.PI) / 360) *
    Math.abs(CAMERA_PROPS.position[2] - LAYOUT.z);
  const pixelsPerWorldUnit = safeViewportHeight / visibleHeight;

  return {
    marginLeftPx,
    marginTopPx,
    menuHeightPx,
    pixelsPerWorldUnit,
    menuScale:
      menuWidthPx /
      Math.max(0.0001, MODE_MENU_LAYOUT.localWidth * pixelsPerWorldUnit),
    menuWidthPx,
    planetExclusionPaddingPx,
  } as const;
}

const menuExpansion =
  Object.values(MENU_ANIMATION.verticalMarginAmplitudes).reduce(
    (sum, gap) => sum + gap,
    0,
  ) *
    MENU_ANIMATION.verticalMarginScales[1] +
  Math.abs(MENU_ANIMATION.separatorWaveAmplitude);

function getTroughRotation(widthRatio: number) {
  const tuning = RESPONSIVE_SCALE;
  const progress = clampValue(
    (widthRatio - tuning.minTroughRotationWidthRatio) /
      (tuning.referenceScale - tuning.minTroughRotationWidthRatio),
    0,
    1,
  );
  const multiplier = interpolate(
    tuning.minTroughRotationScale,
    tuning.maxTroughRotationScale,
    progress,
  );
  return [
    LAYOUT.mainMenuRotation[0] * multiplier,
    LAYOUT.mainMenuRotation[1] * multiplier,
    LAYOUT.mainMenuRotation[2] * multiplier,
  ] as const;
}

/** Both cameras show the same area at the menu plane. Fit the 3D group in
 * CSS pixels before applying the animated rotation and camera parallax. */
export function getMainMenuLayout(
  width: number,
  height: number,
  rail: { left: number; top: number } | null,
) {
  const flat = getTwoDimensionalMenuLayoutPx(width, height);
  const { pixelsPerWorldUnit } = flat;
  const { localWidth, localHeight } = MODE_MENU_LAYOUT;
  const tuning = RESPONSIVE_SCALE;
  const widthRatio = width / tuning.referenceWidth;
  const troughRotation = getTroughRotation(widthRatio);
  const preferredScale = Math.max(
    clampValue(widthRatio, tuning.min, tuning.max),
    flat.menuScale * tuning.flatWidthRatio,
  );
  const driftX = CAMERA_POINTER_SHIFT.maxOffsetX * pixelsPerWorldUnit;
  const driftY = CAMERA_POINTER_SHIFT.maxOffsetY * pixelsPerWorldUnit;
  const insetX = driftX + tuning.edgeGapPx;
  const insetY = driftY + tuning.edgeGapPx;

  // At the forward tilt the right end of the title is closer to the lens.
  // Its extra depth narrows the top of the camera frustum by this much.
  const frontDepth =
    localWidth * Math.abs(Math.sin(troughRotation[1])) +
    TEXT_GEOMETRY.height +
    TEXT_GEOMETRY.bevelThickness;
  const tiltRise = frontDepth * Math.tan((CAMERA_PROPS.fov * Math.PI) / 360);
  const top = MODE_MENU_LAYOUT.localTopY + tiltRise;

  // Allow for the tilt and the expanding gaps between the animated rows.
  const fitWidth = (space: number) =>
    (space - 2 * insetX) /
    (localWidth * tuning.widthAllowance * pixelsPerWorldUnit);
  const fitHeight = (space: number) =>
    (space - 2 * insetY) /
    ((localHeight + menuExpansion + tiltRise) * pixelsPerWorldUnit);
  // Either side of the lower-right rail is usable. Taking the larger fit
  // naturally switches from above it on phones to beside it in landscape.
  const railLimit = rail
    ? Math.max(fitWidth(rail.left), fitHeight(rail.top))
    : Infinity;
  const scale = Math.max(
    0.01,
    Math.min(
      preferredScale,
      fitWidth(width),
      (height * tuning.maxHeightRatio) / (localHeight * pixelsPerWorldUnit),
      railLimit,
    ),
  );
  const perspective = {
    scale,
    marginX: Math.max(LAYOUT.marginX * scale, insetX / pixelsPerWorldUnit),
    marginY: Math.max(
      LAYOUT.marginY * scale,
      top * scale + insetY / pixelsPerWorldUnit,
    ),
  };
  return { flat, perspective, troughRotation };
}

export function getTwoDimensionalMenuExclusionRadiusPx(
  viewportWidth: number,
  viewportHeight: number,
) {
  const layout = getTwoDimensionalMenuLayoutPx(viewportWidth, viewportHeight);
  const farthestX = layout.marginLeftPx + layout.menuWidthPx;
  const farthestY = layout.marginTopPx + layout.menuHeightPx;

  return Math.hypot(farthestX, farthestY) + layout.planetExclusionPaddingPx;
}
