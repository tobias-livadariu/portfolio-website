import { useLayoutEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type {
  BufferGeometry,
  Camera,
  InstancedMesh,
  Material,
  Object3D,
  Scene,
  WebGLRenderer,
} from "three";
import {
  Color,
  DoubleSide,
  LinearFilter,
  Matrix4,
  MeshBasicMaterial,
  RGBAFormat,
  ShaderMaterial,
  Uniform,
  Vector2,
  Vector4,
  WebGLRenderTarget,
} from "three";
import {
  FullScreenQuad,
  Pass,
} from "three/examples/jsm/postprocessing/Pass.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";
import { useBackgroundMode } from "../../background/background-mode-core";
import { useLandingMenuCovered } from "../../landing/landing-menu-store";
import { UI_HALO, UI_HALO_MODE_TUNING } from "./main-menu.constants";
import AsciiPass from "../postprocessing/AsciiPass";

const INITIAL_HALO_TUNING = UI_HALO_MODE_TUNING["3d"];

type RenderableObject = Object3D & {
  isMesh?: boolean;
  isSprite?: boolean;
  material?: Material | Material[];
};

interface RenderableSnapshot {
  material: Material | Material[] | undefined;
  object: RenderableObject;
  visible: boolean;
}

type MaskMaterialGetter = (object: Object3D) => Material;

function createHaloMaterial(maskTexture: WebGLRenderTarget["texture"]) {
  return new ShaderMaterial({
    uniforms: {
      backgroundColor: new Uniform(new Color(UI_HALO.backgroundColor)),
      expandedMaskEnd: new Uniform(INITIAL_HALO_TUNING.expandedMaskEnd),
      expandedMaskStart: new Uniform(UI_HALO.expandedMaskStart),
      // Screen rectangle, in UV space, outside which no halo can exist.
      haloBounds: new Uniform(new Vector4(0, 0, 1, 1)),
      haloColor: new Uniform(new Color(UI_HALO.color)),
      inputTexture: new Uniform(null),
      maskTexture: new Uniform(maskTexture),
      opacity: new Uniform(UI_HALO.opacity),
      outputAlpha: new Uniform(UI_HALO.outputAlpha),
      radiusPx: new Uniform(INITIAL_HALO_TUNING.radiusPx),
      texelSize: new Uniform(new Vector2(1, 1)),
    },
    vertexShader: `
      varying vec2 vUv;

      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      #define MAX_SAMPLE_RADIUS ${UI_HALO.maxSampleRadiusPx}

      uniform vec3 haloColor;
      uniform vec3 backgroundColor;
      uniform sampler2D inputTexture;
      uniform sampler2D maskTexture;
      uniform float expandedMaskEnd;
      uniform float expandedMaskStart;
      uniform vec4 haloBounds;
      uniform float opacity;
      uniform float outputAlpha;
      uniform float radiusPx;
      uniform vec2 texelSize;
      varying vec2 vUv;

      void main() {
        vec4 sceneColor = texture2D(inputTexture, vUv);
        sceneColor.rgb = mix(backgroundColor, sceneColor.rgb, sceneColor.a);

        /* No masked pixel lies within the halo radius of anything outside
           these bounds, so the search below would return an empty halo and
           this exact colour. Leaving early skips it for most of the screen. */
        if (
          vUv.x < haloBounds.x ||
          vUv.y < haloBounds.y ||
          vUv.x > haloBounds.z ||
          vUv.y > haloBounds.w
        ) {
          gl_FragColor = vec4(sceneColor.rgb, outputAlpha);
          return;
        }

        float center = texture2D(maskTexture, vUv).r;
        float neighbor = 0.0;

        for (int y = -MAX_SAMPLE_RADIUS; y <= MAX_SAMPLE_RADIUS; y++) {
          for (int x = -MAX_SAMPLE_RADIUS; x <= MAX_SAMPLE_RADIUS; x++) {
            vec2 pixelOffset = vec2(float(x), float(y));
            float distanceFromCenter = length(pixelOffset);

            if (distanceFromCenter > 0.0 && distanceFromCenter <= radiusPx) {
              vec2 sampleUv = vUv + pixelOffset * texelSize;
              vec4 sampleValue = texture2D(maskTexture, sampleUv);
              float sampleMask = sampleValue.r;

              if (sampleMask > 0.0) {
                float radiusScale = clamp(
                  sampleValue.g / max(sampleMask, 0.0001),
                  0.0,
                  1.0
                );

                if (distanceFromCenter <= radiusPx * radiusScale) {
                  neighbor = max(neighbor, sampleMask);
                }
              }
            }
          }
        }

        float expandedMask = smoothstep(
          expandedMaskStart,
          expandedMaskEnd,
          max(neighbor, center)
        );
        float halo = expandedMask * opacity;

        gl_FragColor = vec4(mix(sceneColor.rgb, haloColor, halo), outputAlpha);
      }
    `,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
}

function isVisibleMaterial(material: Material | undefined) {
  if (!material || !material.visible) {
    return false;
  }

  const materialWithOpacity = material as Material & {
    opacity?: number;
    transparent?: boolean;
  };

  return !(
    materialWithOpacity.transparent &&
    typeof materialWithOpacity.opacity === "number" &&
    materialWithOpacity.opacity <= 0.001
  );
}

function isRenderableObject(object: Object3D): object is RenderableObject {
  const renderable = object as RenderableObject;
  return Boolean(renderable.isMesh || renderable.isSprite);
}

function shouldMaskObject(object: Object3D) {
  if (object.userData[UI_HALO.skipUserDataKey] || !object.visible) {
    return false;
  }

  if (!isRenderableObject(object)) {
    return false;
  }

  const materials = Array.isArray(object.material)
    ? object.material
    : [object.material];

  return materials.some(isVisibleMaterial);
}

function collectMaskTargets(root: Object3D, targets: Object3D[]) {
  targets.length = 0;

  root.traverse((object) => {
    if (object !== root && shouldMaskObject(object)) {
      targets.push(object);
    }
  });
}

function collectRenderables(scene: Object3D, targets: RenderableObject[]) {
  targets.length = 0;

  scene.traverse((object) => {
    if (isRenderableObject(object)) {
      targets.push(object);
    }
  });
}

class SnapshotPool {
  private readonly pool: RenderableSnapshot[] = [];
  private index = 0;

  reset() {
    this.index = 0;
  }

  acquire(
    object: RenderableObject,
    material: Material | Material[] | undefined,
    visible: boolean,
  ): RenderableSnapshot {
    if (this.index >= this.pool.length) {
      this.pool.push({
        material: undefined,
        object,
        visible: false,
      });
    }

    const snapshot = this.pool[this.index++];
    snapshot.object = object;
    snapshot.material = material;
    snapshot.visible = visible;
    return snapshot;
  }
}

function applyMaskSceneState(
  renderables: readonly RenderableObject[],
  targets: ReadonlySet<Object3D>,
  getMaskMaterial: MaskMaterialGetter,
  pool: SnapshotPool,
  snapshots: RenderableSnapshot[],
) {
  pool.reset();
  snapshots.length = 0;

  for (let i = 0; i < renderables.length; i++) {
    const object = renderables[i];
    snapshots.push(pool.acquire(object, object.material, object.visible));

    if (targets.has(object)) {
      object.visible = true;
      object.material = getMaskMaterial(object);
    } else {
      object.visible = false;
    }
  }
}

function applyVisibilitySceneState(
  renderables: readonly RenderableObject[],
  visibleTargets: ReadonlySet<Object3D>,
  pool: SnapshotPool,
  snapshots: RenderableSnapshot[],
) {
  pool.reset();
  snapshots.length = 0;

  for (let i = 0; i < renderables.length; i++) {
    const object = renderables[i];
    snapshots.push(pool.acquire(object, object.material, object.visible));

    object.visible = visibleTargets.has(object);
  }
}

function restoreSceneState(snapshots: RenderableSnapshot[]) {
  for (let i = 0; i < snapshots.length; i++) {
    const { material, object, visible } = snapshots[i];
    object.visible = visible;

    if (material !== undefined) {
      object.material = material;
    }
  }

  snapshots.length = 0;
}

class UiSceneRenderPass extends Pass {
  private readonly clearSceneColor = new Color(UI_HALO.sceneClearColor);
  private readonly clearColor = new Color();
  private readonly renderCamera: Camera;
  private readonly renderScene: Scene;

  constructor(renderScene: Scene, renderCamera: Camera) {
    super();

    this.clear = true;
    this.needsSwap = false;
    this.renderScene = renderScene;
    this.renderCamera = renderCamera;
  }

  override render(
    renderer: WebGLRenderer,
    writeBuffer: WebGLRenderTarget,
    readBuffer: WebGLRenderTarget,
  ) {
    const previousBackground = this.renderScene.background;
    const previousClearAlpha = renderer.getClearAlpha();
    const uiRoot = this.renderScene.getObjectByName(UI_HALO.rootName);
    const previousRootVisible = uiRoot?.visible;

    renderer.getClearColor(this.clearColor);
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    renderer.setClearColor(this.clearSceneColor, UI_HALO.sceneClearAlpha);
    this.renderScene.background = null;

    try {
      if (uiRoot) {
        uiRoot.visible = false;
      }

      renderer.clear(true, true, true);
      renderer.render(this.renderScene, this.renderCamera);
    } finally {
      if (uiRoot && previousRootVisible !== undefined) {
        uiRoot.visible = previousRootVisible;
      }

      this.renderScene.background = previousBackground;
      renderer.setClearColor(this.clearColor, previousClearAlpha);
    }
  }
}

class UiHaloCompositePass extends Pass {
  readonly ascii: AsciiPass | null;
  private readonly clearColor = new Color();
  private readonly haloMaterial: ShaderMaterial;
  private readonly maskMaterials = new Map<number, MeshBasicMaterial>();
  private readonly maskTarget: WebGLRenderTarget;
  private readonly quad: FullScreenQuad;
  private readonly renderCamera: Camera;
  private readonly renderScene: Scene;
  private readonly selectedObjects: Object3D[];
  private readonly snapshots: RenderableSnapshot[] = [];
  private readonly snapshotPool = new SnapshotPool();
  private readonly renderables: RenderableObject[] = [];
  private readonly targetSet = new Set<Object3D>();
  private readonly clipMatrix = new Matrix4();
  private readonly viewProjectionMatrix = new Matrix4();
  private readonly boundsCorner = new Vector4();
  private currentRadiusPx: number = INITIAL_HALO_TUNING.radiusPx;

  constructor(
    renderScene: Scene,
    renderCamera: Camera,
    selectedObjects: Object3D[],
    ascii: AsciiPass | null,
  ) {
    super();

    this.renderScene = renderScene;
    this.renderCamera = renderCamera;
    this.selectedObjects = selectedObjects;
    this.maskTarget = new WebGLRenderTarget(1, 1, {
      depthBuffer: true,
      format: RGBAFormat,
      magFilter: LinearFilter,
      minFilter: LinearFilter,
      samples: UI_HALO.multisampleCount,
      stencilBuffer: false,
    });
    this.haloMaterial = createHaloMaterial(this.maskTarget.texture);
    this.quad = new FullScreenQuad(this.haloMaterial);
    this.ascii = ascii;
    this.needsSwap = !ascii;
    if (ascii) ascii.setMenuMask(this.maskTarget.texture);
  }

  override setSize(width: number, height: number) {
    const maskWidth = Math.max(1, Math.round(width * UI_HALO.resolutionScale));
    const maskHeight = Math.max(
      1,
      Math.round(height * UI_HALO.resolutionScale),
    );

    this.maskTarget.setSize(maskWidth, maskHeight);
    this.haloMaterial.uniforms.texelSize.value.set(
      1 / maskWidth,
      1 / maskHeight,
    );
    this.haloMaterial.uniforms.radiusPx.value =
      this.currentRadiusPx * UI_HALO.resolutionScale;
  }

  /* Both values are live uniforms; radiusPx stays under the compile-time
     MAX_SAMPLE_RADIUS loop cap, so no shader rebuild is needed. */
  setHaloStrength(radiusPx: number, expandedMaskEnd: number) {
    this.currentRadiusPx = radiusPx;
    this.haloMaterial.uniforms.radiusPx.value =
      radiusPx * UI_HALO.resolutionScale;
    this.haloMaterial.uniforms.expandedMaskEnd.value = expandedMaskEnd;
  }

  override render(
    renderer: WebGLRenderer,
    writeBuffer: WebGLRenderTarget,
    readBuffer: WebGLRenderTarget,
  ) {
    this.targetSet.clear();
    for (let i = 0; i < this.selectedObjects.length; i++) {
      this.targetSet.add(this.selectedObjects[i]);
    }

    collectRenderables(this.renderScene, this.renderables);

    const previousBackground = this.renderScene.background;
    const previousClearAlpha = renderer.getClearAlpha();

    renderer.getClearColor(this.clearColor);
    this.renderScene.background = null;

    applyMaskSceneState(
      this.renderables,
      this.targetSet,
      this.ascii?.maskMaterialFor ?? this.getMaskMaterial,
      this.snapshotPool,
      this.snapshots,
    );

    try {
      renderer.setRenderTarget(this.maskTarget);
      renderer.setClearColor(UI_HALO.maskClearColor, UI_HALO.maskClearAlpha);
      renderer.clear(true, true, true);
      renderer.render(this.renderScene, this.renderCamera);
    } finally {
      restoreSceneState(this.snapshots);
      this.renderScene.background = previousBackground;
      renderer.setClearColor(this.clearColor, previousClearAlpha);
    }

    // CHAR composites the mask and sky once per glyph. Leave the scene
    // buffer intact and skip the pixel halo and the second UI draw.
    if (this.ascii) return;

    this.haloMaterial.uniforms.inputTexture.value = readBuffer.texture;
    this.updateHaloBounds();

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
    }

    if (this.clear) {
      renderer.clear(
        renderer.autoClearColor,
        renderer.autoClearDepth,
        renderer.autoClearStencil,
      );
    }

    this.quad.render(renderer);
    this.renderUiOverlay(renderer, this.targetSet);
  }

  /* Projects every masked object's bounding box to the screen and stores the
     enclosing rectangle, padded by the halo radius, for the shader. Anything
     this cannot bound exactly falls back to the whole screen, which is the
     previous behaviour and always correct. */
  private updateHaloBounds() {
    const bounds = this.haloMaterial.uniforms.haloBounds.value as Vector4;
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;

    this.viewProjectionMatrix.multiplyMatrices(
      this.renderCamera.projectionMatrix,
      this.renderCamera.matrixWorldInverse,
    );

    for (let i = 0; i < this.selectedObjects.length; i++) {
      const object = this.selectedObjects[i] as Object3D & {
        geometry?: BufferGeometry;
      };
      const geometry = object.geometry;

      // An instanced mesh's geometry box does not cover its instances.
      if (!geometry || (object as InstancedMesh).isInstancedMesh) {
        bounds.set(0, 0, 1, 1);
        return;
      }

      if (!geometry.boundingBox) {
        geometry.computeBoundingBox();
      }

      const box = geometry.boundingBox;

      if (!box) {
        bounds.set(0, 0, 1, 1);
        return;
      }

      this.clipMatrix.multiplyMatrices(
        this.viewProjectionMatrix,
        object.matrixWorld,
      );

      for (let corner = 0; corner < 8; corner++) {
        const clip = this.boundsCorner
          .set(
            corner & 1 ? box.max.x : box.min.x,
            corner & 2 ? box.max.y : box.min.y,
            corner & 4 ? box.max.z : box.min.z,
            1,
          )
          .applyMatrix4(this.clipMatrix);

        // Behind the camera, or not a number: no finite rectangle exists.
        if (!(clip.w > 0)) {
          bounds.set(0, 0, 1, 1);
          return;
        }

        const x = clip.x / clip.w;
        const y = clip.y / clip.w;

        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }

    if (minX > maxX) {
      // Nothing is masked, so nothing can have a halo.
      bounds.set(1, 1, 0, 0);
      return;
    }

    const texelSize = this.haloMaterial.uniforms.texelSize.value as Vector2;
    const paddingTexels =
      (this.haloMaterial.uniforms.radiusPx.value as number) +
      UI_HALO.boundsPaddingPx;

    bounds.set(
      minX * 0.5 + 0.5 - paddingTexels * texelSize.x,
      minY * 0.5 + 0.5 - paddingTexels * texelSize.y,
      maxX * 0.5 + 0.5 + paddingTexels * texelSize.x,
      maxY * 0.5 + 0.5 + paddingTexels * texelSize.y,
    );
  }

  private getMaskMaterial = (object: Object3D) => {
    const radiusScale = this.getHaloRadiusScale(object);
    const cachedMaterial = this.maskMaterials.get(radiusScale);

    if (cachedMaterial) {
      return cachedMaterial;
    }

    const maskColor = new Color(UI_HALO.maskColor);
    maskColor.g = radiusScale;

    const material = new MeshBasicMaterial({
      color: maskColor,
      depthTest: true,
      depthWrite: true,
      side: DoubleSide,
      toneMapped: false,
    });

    this.maskMaterials.set(radiusScale, material);

    return material;
  };

  private getHaloRadiusScale(object: Object3D) {
    const radiusScale = object.userData[UI_HALO.radiusScaleUserDataKey];

    if (typeof radiusScale !== "number" || !Number.isFinite(radiusScale)) {
      return 1;
    }

    return Math.min(1, Math.max(0, radiusScale));
  }

  private renderUiOverlay(
    renderer: WebGLRenderer,
    visibleTargets: ReadonlySet<Object3D>,
  ) {
    const previousAutoClear = renderer.autoClear;
    const previousBackground = this.renderScene.background;

    renderer.clearDepth();
    renderer.autoClear = false;
    this.renderScene.background = null;
    applyVisibilitySceneState(
      this.renderables,
      visibleTargets,
      this.snapshotPool,
      this.snapshots,
    );

    try {
      renderer.render(this.renderScene, this.renderCamera);
    } finally {
      restoreSceneState(this.snapshots);
      this.renderScene.background = previousBackground;
      renderer.autoClear = previousAutoClear;
    }
  }

  override dispose() {
    this.quad.dispose();
    this.haloMaterial.dispose();
    this.maskMaterials.forEach((material) => {
      material.dispose();
    });
    this.maskMaterials.clear();
    this.maskTarget.dispose();
  }
}

export default function UiHaloPass() {
  const { gl, scene, camera, size, viewport } = useThree();
  const { visualMode } = useBackgroundMode();
  const covered = useLandingMenuCovered();
  const composerRef = useRef<EffectComposer | null>(null);
  const haloPassRef = useRef<UiHaloCompositePass | null>(null);
  const maskTargetsRef = useRef<Object3D[]>([]);

  useLayoutEffect(() => {
    const selectedObjects = maskTargetsRef.current;
    const composer = new EffectComposer(gl);
    const asciiPass = visualMode === "ascii" ? new AsciiPass() : null;
    const haloPass = new UiHaloCompositePass(
      scene,
      camera,
      selectedObjects,
      asciiPass,
    );
    const smaaPass = !asciiPass && UI_HALO.smaaEnabled ? new SMAAPass() : null;
    const outputPass = asciiPass ?? new OutputPass();

    composer.addPass(new UiSceneRenderPass(scene, camera));
    composer.addPass(haloPass);
    if (smaaPass) {
      composer.addPass(smaaPass);
    }
    composer.addPass(outputPass);

    composerRef.current = composer;
    haloPassRef.current = haloPass;

    return () => {
      selectedObjects.length = 0;
      composerRef.current = null;
      haloPassRef.current = null;
      composer.dispose();
      haloPass.dispose();
      smaaPass?.dispose();
      outputPass.dispose();
    };
  }, [camera, gl, scene, visualMode]);

  useLayoutEffect(() => {
    const composer = composerRef.current;

    if (!composer) {
      return;
    }

    composer.setPixelRatio(visualMode === "ascii" ? 1 : viewport.dpr);
    composer.setSize(size.width, size.height);
  }, [gl, size.height, size.width, viewport.dpr, visualMode]);

  /* The mode only flips while the transition overlay covers the screen, so
     the halo strength change is never visible as a pop. */
  useLayoutEffect(() => {
    if (visualMode === "ascii") return;
    const tuning = UI_HALO_MODE_TUNING[visualMode];

    haloPassRef.current?.setHaloStrength(
      tuning.radiusPx,
      tuning.expandedMaskEnd,
    );
  }, [camera, gl, scene, visualMode]);

  useFrame((_, delta) => {
    const composer = composerRef.current;
    const haloPass = haloPassRef.current;

    if (!composer || !haloPass) {
      return;
    }

    // The scene pass already excludes the menu. Skip its mask, full-screen
    // composite and lettering together while a document covers the landing.
    haloPass.enabled = !covered;
    if (haloPass.ascii) {
      haloPass.ascii.menuVisible = !covered;
      haloPass.ascii.setDisplaySize(
        gl.domElement.width,
        gl.domElement.height,
        gl.getPixelRatio(),
      );
    }
    const root = !covered && scene.getObjectByName(UI_HALO.rootName);

    if (root) {
      collectMaskTargets(root, maskTargetsRef.current);
    } else {
      maskTargetsRef.current.length = 0;
    }

    composer.render(delta);
  }, UI_HALO.renderPriority);

  return null;
}
