// Profile SVG and portfolio headers share this orthographic projection.
// The atlas is already lit. Keep the material labels and relight them in
// camera space, otherwise the original highlight would orbit with the land.
type Strip = { red: Float32Array; green: Float32Array; blue: Float32Array };
type Palette = readonly number[];
interface Globe {
  tilt: number;
  elevation: number;
  terrain: Palette;
  cloud: Palette;
  sea: Palette;
  land: Palette;
  vapor: Palette;
  glint: number;
}

export const STRIP_WIDTH = 8;
export const STRIP_HEIGHT = 100;

// The centre moves about eight source pixels per tick in these 100px
// exports. Joining those strips approximates a continuous longitude map.
export function centreStrip(frame: {
  x: number;
  y: number;
  w: number;
  h: number;
}) {
  return { ...frame, x: frame.x + (frame.w - STRIP_WIDTH) / 2, w: STRIP_WIDTH };
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const radians = Math.PI / 180;
const lightX = 0.504,
  lightY = -0.48;
const lightZ = Math.sqrt(1 - lightX ** 2 - lightY ** 2);
const halfLength = Math.sqrt(2 + 2 * lightZ);
const cloudRadius = 1.033;

function materialMap(strips: Strip[], globe: Globe) {
  const width = strips.length * STRIP_WIDTH;
  const map = new Uint8Array(width * STRIP_HEIGHT);
  strips.forEach(({ red, green, blue }, frame) => {
    for (let i = 0; i < red.length; i++) {
      const rgb =
        (Math.round(red[i] * 255) << 16) |
        (Math.round(green[i] * 255) << 8) |
        Math.round(blue[i] * 255);
      const column =
        (frame * STRIP_WIDTH + (i % STRIP_WIDTH) + width - STRIP_WIDTH / 2) %
        width;
      const index = Math.floor(i / STRIP_WIDTH) * width + column;
      map[index] = globe.terrain.includes(rgb)
        ? 1
        : globe.cloud.includes(rgb)
          ? 2
          : 0;
    }
  });
  return map;
}

function channel(palette: Palette, t: number, shift: number) {
  const p = clamp(t) * (palette.length - 1);
  const i = Math.min(Math.floor(p), palette.length - 2);
  return mix(
    (palette[i] >> shift) & 255,
    (palette[i + 1] >> shift) & 255,
    p - i,
  );
}

export function createGlobe(
  strips: Strip[],
  globe: Globe,
  columns: number,
  rows: number,
  ramp: string,
  levels: number,
  samples: number,
) {
  const map = materialMap(strips, globe);
  const width = strips.length * STRIP_WIDTH;
  const cosTilt = Math.cos(globe.tilt * radians),
    sinTilt = Math.sin(globe.tilt * radians);
  const cosElevation = Math.cos(globe.elevation * radians),
    sinElevation = Math.sin(globe.elevation * radians);
  const sampleCount = samples * samples;
  const mid = (samples - 1) / 2;
  const contourThreshold = 0.104 * sampleCount * samples;
  const steps = levels >= 2 ? levels - 1 : 255;
  function encode(value: number) {
    return Math.round((255 * Math.round(clamp(value / 255) * steps)) / steps)
      .toString(16)
      .padStart(2, "0");
  }

  // Rotate the viewing ray's intersection into the globe's coordinate
  // system. Blend equal-area and angular latitude to fit the source poles.
  function address(x: number, y: number) {
    const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
    const east = x * cosTilt - y * sinTilt;
    const up = -x * sinTilt - y * cosTilt;
    const latitude = Math.max(
      -1,
      Math.min(1, up * cosElevation + z * sinElevation),
    );
    const longitude =
      Math.atan2(east, z * cosElevation - up * sinElevation) / (2 * Math.PI);
    const v = 0.55 * latitude + ((0.45 * 2) / Math.PI) * Math.asin(latitude);
    const row = Math.floor(STRIP_HEIGHT / 2 - (STRIP_HEIGHT / 2 - 1) * v);
    return row * width + (Math.floor((1 - longitude) * width) % width);
  }

  // All three intersections stay fixed on screen. Only longitude advances
  // each frame, so the browser pays for the trigonometry once per grid.
  const cells = Array.from({ length: rows }, (_, row) =>
    Array.from({ length: columns }, (_, column) => {
      // The right sprite is native. The left sprite and README mirror it.
      const x = 1 - (2 * column + 1) / columns,
        y = (2 * row + 1) / rows - 1;
      const r2 = x * x + y * y;
      if (r2 > 1) return null;
      const z = Math.sqrt(1 - r2);
      const normalLight = x * lightX + y * lightY + z * lightZ;
      const light = clamp(1.09 * normalLight - 0.09);
      const specular =
        globe.glint * clamp((normalLight + z) / halfLength) ** 24;
      // Approximate the longer path through a thin atmosphere at grazing
      // angles. The night side gets only a little reflected light.
      const edge = (1 - z) ** 2 * (0.69 + 0.45 * light);
      const addresses = new Uint32Array(sampleCount * 3);
      for (let i = 0; i < sampleCount; i++) {
        const u = x + (2 * ((i % samples) - mid)) / (columns * samples);
        const v = y + (2 * (Math.floor(i / samples) - mid)) / (rows * samples);
        // Clamp edge samples to the limb, keeping a symmetric footprint
        // for the contour estimate even where a cell straddles space.
        const radius = Math.max(1, Math.hypot(u, v));
        const sx = u / radius,
          sy = v / radius;
        const w = Math.sqrt(Math.max(0, 1 - sx * sx - sy * sy));
        const dot = sx * lightX + sy * lightY + w * lightZ;
        // Intersect the ray toward the sun with the elevated cloud shell.
        const distance = Math.sqrt(dot * dot + cloudRadius ** 2 - 1) - dot;
        addresses[3 * i] = address(sx, sy);
        addresses[3 * i + 1] = address(sx / cloudRadius, sy / cloudRadius);
        addresses[3 * i + 2] = address(
          (sx + distance * lightX) / cloudRadius,
          (sy + distance * lightY) / cloudRadius,
        );
      }
      return { light, specular, edge, addresses };
    }),
  );

  return function frame(index: number) {
    // Wrap inside each latitude band, including the last-to-first frame.
    const offset = (index % strips.length) * STRIP_WIDTH;
    function read(address: number) {
      return map[
        address + offset - ((address % width) + offset >= width ? width : 0)
      ];
    }
    return cells.map((row) =>
      row.map((cell) => {
        if (!cell) return { char: " ", color: "transparent" };
        const { light, specular, edge, addresses } = cell;
        let land = 0,
          cloud = 0,
          shadow = 0,
          gx = 0,
          gy = 0;
        for (let i = 0; i < sampleCount; i++) {
          const ground = read(addresses[i * 3]) === 1;
          const cloudy = read(addresses[i * 3 + 1]) === 2;
          if (cloudy) cloud++;
          else if (ground) land++;
          if (light > 0 && read(addresses[i * 3 + 2]) === 2) shadow++;
          const contrast = cloudy ? 1 : ground ? -1 : 0;
          gx += contrast * ((i % samples) - mid);
          gy += contrast * (Math.floor(i / samples) - mid);
        }
        land /= sampleCount;
        cloud /= sampleCount;
        const sea = Math.max(0, 1 - land - cloud);
        // A directional change in coverage tilts the shore toward or
        // away from the light. Restrict the relief to mixed land cells.
        const slope = (gx * lightX + gy * lightY) / contourThreshold;
        const relief = land * (1 - land) * slope * light;
        const sun = light * (1 - (0.4 * shadow) / sampleCount);
        const glint = sea * specular * (1 - shadow / sampleCount);
        const density =
          0.184 +
          0.738 * sun +
          0.24 * relief +
          0.17 * glint +
          0.15 * edge +
          (0.115 - 0.25 * sun) * land +
          (0.093 + 0.738 * (light - sun)) * cloud;
        let char = ramp[Math.round((ramp.length - 1) * clamp(density))];
        if (light > 0.12 && Math.hypot(gx, gy) > contourThreshold) {
          char =
            Math.abs(gx) > Math.abs(gy) * 1.35
              ? "|"
              : Math.abs(gy) > Math.abs(gx) * 1.7
                ? "-"
                : gx * gy < 0
                  ? "/"
                  : "\\";
        }
        function ink(shift: number, haze: number) {
          const color =
            sea *
              channel(globe.sea, 0.038 + 0.79 * sun + 0.119 * glint, shift) +
            land *
              channel(globe.land, 0.275 + 0.635 * sun + 0.4 * relief, shift) +
            cloud * channel(globe.vapor, 0.17 + 0.795 * light, shift);
          return encode(mix(color, haze, edge * 0.67));
        }
        return { char, color: "#" + ink(16, 92) + ink(8, 196) + ink(0, 220) };
      }),
    );
  };
}

export const headerGlobes: ReadonlyMap<string, Globe> = new Map([
  [
    "islands-1",
    {
      tilt: 14,
      elevation: 21,
      glint: 1,
      terrain: [0xc8d45d, 0x283540, 0x63ab3f, 0x2f5753],
      cloud: [0xdfe0e8, 0x404973, 0xa3a7c2, 0x686f99],
      sea: [0x273047, 0x36547b, 0x4ca9c9, 0x93f3cd, 0xc7ffeb],
      land: [0x333e48, 0x508064, 0x8dc955, 0xe5f169, 0xffffb8],
      vapor: [0x3c446b, 0x626f93, 0x939fbc, 0xdde2f1, 0xf3f8ff],
    },
  ],
  [
    "terran-wet-1",
    {
      tilt: -19,
      elevation: 14,
      glint: 0.75,
      terrain: [0x63ab3f, 0x3b7d4f],
      cloud: [0xf5ffe8, 0x686f99, 0xdfe0e8, 0x404973],
      sea: [0x242e3b, 0x284950, 0x356766, 0x50a6b9, 0xa2e3cc],
      land: [0x26453e, 0x35644c, 0x4c8e48, 0x7ecb53, 0xc6e791],
      vapor: [0x383d67, 0x5a608c, 0x9ca7bc, 0xe0e5df, 0xf5ffe8],
    },
  ],
  [
    "ice-world-1",
    {
      tilt: 23,
      elevation: -16,
      glint: 0.8,
      terrain: [0x4fa4b8, 0x4c6885, 0x3a3f5e],
      cloud: [0xe1f2ff, 0xc0e3ff, 0x5e70a5, 0x404973],
      sea: [0x444a72, 0x787ba7, 0xb2c0df, 0xf4fbff, 0xffffff],
      land: [0x233650, 0x35446c, 0x416689, 0x55a8c6, 0x90e2ef],
      vapor: [0x374071, 0x5e70a5, 0x9bbde3, 0xc0e3ff, 0xf4fbff],
    },
  ],
]);
