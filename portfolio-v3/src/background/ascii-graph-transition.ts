import { COLOR_PALETTE_STR } from "../theme/colors";

/**
 * Art-direction knobs for the full-screen transition into ASCII mode.
 *
 * The effect is a weighted triangular graph. Dijkstra exploration begins at
 * the renderer control, reaches the top-left goal, and then a goal-originating
 * wave closes any faces that the search did not already visit. Glyph colors
 * are assigned once and never change during a transition.
 *
 * Nothing is hidden behind a blank cover. While the graph grows, the outgoing
 * scene glides to rest underneath, and each enclosed triangle dims it and
 * fills with characters. The resting scene is then held as a still, and the
 * return wave breaks the triangles away from the goal, uncovering the
 * live ASCII scene.
 */
export const ASCII_GRAPH_TRANSITION = {
  /* How long the graph takes to grow across the outgoing scene. Kept near
     the other two covers so the three transitions share a tempo; the
     last junction lights up as the first CHAR frame is prepared. */
  coverDurationMs: 610,
  clearDurationMs: 645,
  // Typical distance between graph nodes at the reference viewport width.
  nodeSpacingPx: 118,
  // Viewport width at which nodeSpacingPx applies exactly.
  referenceViewportWidthPx: 1_440,
  // Controls how gently graph dimensions respond to viewport width.
  responsiveScaleExponent: 0.22,
  // Smallest responsive scale on narrow screens.
  minimumResponsiveScale: 0.72,
  // Largest responsive scale on ultrawide screens.
  maximumResponsiveScale: 1.16,
  // Random interior-node displacement as a fraction of node spacing.
  nodeJitterRatio: 0.24,
  // Random addition to every graph edge weight. Higher is more dendritic.
  edgeWeightJitter: 1.55,
  // Portion of the cover timeline at which Dijkstra reaches the top-left goal.
  goalFoundProgress: 0.93,
  // Shapes the top-left wave after the goal is reached. Below 1 moves quickly.
  explosionDistanceExponent: 0.82,
  // Progress span over which an enclosed triangular face grows to full size.
  facePopProgressSpan: 0.075,
  // Cells near a triangle's edges release first and its center leaves last.
  clearSpan: 0.057,
  faceOverdrawScale: 1.035,
  rampMs: 104,
  fillColors: [
    COLOR_PALETTE_STR.campfireAsh,
    COLOR_PALETTE_STR.campfireAshDark,
    COLOR_PALETTE_STR.mutedWhite,
  ],
  /* Weighted palette measured from the finished ASCII scene's non-black
     pixels, then slightly saturated. No saturated-red entry is used. */
  colors: [
    { color: COLOR_PALETTE_STR.campfireAsh, weight: 0.24 },
    { color: COLOR_PALETTE_STR.campfireAshDark, weight: 0.2 },
    { color: COLOR_PALETTE_STR.campfire, weight: 0.14 },
    { color: "#b05a54", weight: 0.1 },
    { color: "#76cce6", weight: 0.1 },
    { color: "#7f9ed8", weight: 0.09 },
    { color: "#79bd9a", weight: 0.07 },
    { color: COLOR_PALETTE_STR.mutedWhite, weight: 0.06 },
  ],
} as const;

export interface AsciiTransitionNode {
  color: string;
  startProgress: number;

  x: number;
  y: number;
}

export interface AsciiTransitionEdge {
  a: number;
  b: number;
  color: string;
  isGoalPath: boolean;
  isTreeEdge: boolean;
  startProgress: number;
  endProgress: number;
}

export interface AsciiTransitionFace {
  a: number;
  b: number;
  c: number;
  coverProgress: number;
}

export interface AsciiTransitionField {
  edges: AsciiTransitionEdge[];
  faces: AsciiTransitionFace[];
  goalIndex: number;
  height: number;
  nodes: AsciiTransitionNode[];
  responsiveScale: number;
  seedIndex: number;
  width: number;
}

interface GraphEdge {
  a: number;
  b: number;
  color: string;
}

interface HeapEntry {
  distance: number;
  index: number;
}

function clamp(value: number, minimum = 0, maximum = 1) {
  return Math.min(maximum, Math.max(minimum, value));
}

function getResponsiveScale(width: number) {
  return clamp(
    (Math.max(1, width) / ASCII_GRAPH_TRANSITION.referenceViewportWidthPx) **
      ASCII_GRAPH_TRANSITION.responsiveScaleExponent,
    ASCII_GRAPH_TRANSITION.minimumResponsiveScale,
    ASCII_GRAPH_TRANSITION.maximumResponsiveScale,
  );
}

function pickColor(random: () => number) {
  const totalWeight = ASCII_GRAPH_TRANSITION.colors.reduce(
    (sum, entry) => sum + entry.weight,
    0,
  );
  let target = random() * totalWeight;

  for (const entry of ASCII_GRAPH_TRANSITION.colors) {
    target -= entry.weight;
    if (target <= 0) {
      return entry.color;
    }
  }

  return ASCII_GRAPH_TRANSITION.colors.at(-1)?.color ?? "#ffffff";
}

function pushHeap(heap: HeapEntry[], entry: HeapEntry) {
  heap.push(entry);
  let index = heap.length - 1;

  while (index > 0) {
    const parent = (index - 1) >> 1;
    if (heap[parent].distance <= entry.distance) {
      break;
    }
    heap[index] = heap[parent];
    index = parent;
  }

  heap[index] = entry;
}

function popHeap(heap: HeapEntry[]) {
  const first = heap[0];
  const last = heap.pop();

  if (!first || !last || heap.length === 0) {
    return first ?? null;
  }

  let index = 0;
  while (true) {
    const left = index * 2 + 1;
    const right = left + 1;
    if (left >= heap.length) {
      break;
    }
    const child =
      right < heap.length && heap[right].distance < heap[left].distance
        ? right
        : left;
    if (heap[child].distance >= last.distance) {
      break;
    }
    heap[index] = heap[child];
    index = child;
  }
  heap[index] = last;
  return first;
}

function findNearestNode(
  positions: ReadonlyArray<{ x: number; y: number }>,
  x: number,
  y: number,
) {
  let nearestIndex = 0;
  let nearestDistance = Number.POSITIVE_INFINITY;

  for (let index = 0; index < positions.length; index += 1) {
    const distance = Math.hypot(positions[index].x - x, positions[index].y - y);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestIndex = index;
    }
  }

  return nearestIndex;
}

/** Build one graph per mode transition and retain it across all three phases. */
export function buildAsciiTransitionField(
  width: number,
  height: number,
  seedX: number,
  seedY: number,
  random: () => number = Math.random,
): AsciiTransitionField {
  const safeWidth = Math.max(1, width);
  const safeHeight = Math.max(1, height);
  const responsiveScale = getResponsiveScale(safeWidth);
  const spacing = ASCII_GRAPH_TRANSITION.nodeSpacingPx * responsiveScale;
  const columns = Math.max(3, Math.ceil(safeWidth / spacing) + 1);
  const rows = Math.max(3, Math.ceil(safeHeight / spacing) + 1);
  const positions: Array<{ x: number; y: number }> = [];

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const boundaryX = column === 0 || column === columns - 1;
      const boundaryY = row === 0 || row === rows - 1;
      const jitterX = boundaryX
        ? 0
        : (random() - 0.5) * spacing * ASCII_GRAPH_TRANSITION.nodeJitterRatio;
      const jitterY = boundaryY
        ? 0
        : (random() - 0.5) * spacing * ASCII_GRAPH_TRANSITION.nodeJitterRatio;

      positions.push({
        x: (column / (columns - 1)) * safeWidth + jitterX,
        y: (row / (rows - 1)) * safeHeight + jitterY,
      });
    }
  }

  const adjacency: Array<Array<{ index: number; weight: number }>> = Array.from(
    { length: positions.length },
    () => [],
  );
  const graphEdges: GraphEdge[] = [];
  const edgeByKey = new Map<string, number>();
  const faces: AsciiTransitionFace[] = [];

  const addEdge = (a: number, b: number) => {
    const low = Math.min(a, b);
    const high = Math.max(a, b);
    const key = `${low}:${high}`;
    const existing = edgeByKey.get(key);
    if (existing !== undefined) {
      return existing;
    }

    const distance = Math.hypot(
      positions[a].x - positions[b].x,
      positions[a].y - positions[b].y,
    );
    const weight =
      (distance / Math.max(spacing, 1)) *
      (1 + ASCII_GRAPH_TRANSITION.edgeWeightJitter * random());
    const index = graphEdges.length;

    graphEdges.push({
      a,
      b,
      color: pickColor(random),
    });
    edgeByKey.set(key, index);
    adjacency[a].push({ index: b, weight });
    adjacency[b].push({ index: a, weight });
    return index;
  };

  const indexAt = (column: number, row: number) => row * columns + column;

  for (let row = 0; row < rows - 1; row += 1) {
    for (let column = 0; column < columns - 1; column += 1) {
      const topLeft = indexAt(column, row);
      const topRight = indexAt(column + 1, row);
      const bottomLeft = indexAt(column, row + 1);
      const bottomRight = indexAt(column + 1, row + 1);

      addEdge(topLeft, topRight);
      addEdge(topLeft, bottomLeft);
      addEdge(topRight, bottomRight);
      addEdge(bottomLeft, bottomRight);

      if (random() < 0.5) {
        addEdge(topLeft, bottomRight);
        faces.push(
          { a: topLeft, b: topRight, c: bottomRight, coverProgress: 0 },
          { a: topLeft, b: bottomRight, c: bottomLeft, coverProgress: 0 },
        );
      } else {
        addEdge(topRight, bottomLeft);
        faces.push(
          { a: topLeft, b: topRight, c: bottomLeft, coverProgress: 0 },
          { a: topRight, b: bottomRight, c: bottomLeft, coverProgress: 0 },
        );
      }
    }
  }

  const seedIndex = findNearestNode(positions, seedX, seedY);
  const goalIndex = findNearestNode(positions, 0, 0);
  const distances = new Float64Array(positions.length).fill(Infinity);
  const predecessors = new Int32Array(positions.length).fill(-1);
  const settled = new Uint8Array(positions.length);
  const heap: HeapEntry[] = [];

  distances[seedIndex] = 0;
  pushHeap(heap, { distance: 0, index: seedIndex });

  while (heap.length > 0) {
    const current = popHeap(heap);
    if (!current || settled[current.index]) {
      continue;
    }
    settled[current.index] = 1;

    for (const neighbor of adjacency[current.index]) {
      const candidate = current.distance + neighbor.weight;
      if (candidate < distances[neighbor.index]) {
        distances[neighbor.index] = candidate;
        predecessors[neighbor.index] = current.index;
        pushHeap(heap, { distance: candidate, index: neighbor.index });
      }
    }
  }

  const goalDistance = Math.max(distances[goalIndex], 1e-6);
  const cornerDistance = Math.max(Math.hypot(safeWidth, safeHeight), 1);
  const nodes: AsciiTransitionNode[] = positions.map((position, index) => {
    const searchProgress =
      distances[index] <= goalDistance
        ? (distances[index] / goalDistance) *
          ASCII_GRAPH_TRANSITION.goalFoundProgress
        : Number.POSITIVE_INFINITY;
    const explosionDistance =
      Math.hypot(position.x, position.y) / cornerDistance;
    const explosionProgress =
      ASCII_GRAPH_TRANSITION.goalFoundProgress +
      explosionDistance ** ASCII_GRAPH_TRANSITION.explosionDistanceExponent *
        (1 - ASCII_GRAPH_TRANSITION.goalFoundProgress);

    return {
      color: pickColor(random),
      startProgress: clamp(Math.min(searchProgress, explosionProgress)),
      x: position.x,
      y: position.y,
    };
  });

  for (const face of faces) {
    face.coverProgress = Math.max(
      nodes[face.a].startProgress,
      nodes[face.b].startProgress,
      nodes[face.c].startProgress,
    );
  }

  const goalPathEdges = new Set<string>();
  let pathNode = goalIndex;
  while (predecessors[pathNode] >= 0) {
    const previous = predecessors[pathNode];
    goalPathEdges.add(
      `${Math.min(pathNode, previous)}:${Math.max(pathNode, previous)}`,
    );
    pathNode = previous;
  }

  const edges = graphEdges.map((edge) => {
    const key = `${Math.min(edge.a, edge.b)}:${Math.max(edge.a, edge.b)}`;
    return {
      a: edge.a,
      b: edge.b,
      color: edge.color,
      endProgress: Math.max(
        nodes[edge.a].startProgress,
        nodes[edge.b].startProgress,
      ),
      isGoalPath: goalPathEdges.has(key),
      isTreeEdge:
        predecessors[edge.a] === edge.b || predecessors[edge.b] === edge.a,

      startProgress: Math.min(
        nodes[edge.a].startProgress,
        nodes[edge.b].startProgress,
      ),
    };
  });

  return {
    edges,
    faces,
    goalIndex,
    height: safeHeight,
    nodes,
    responsiveScale,
    seedIndex,
    width: safeWidth,
  };
}
