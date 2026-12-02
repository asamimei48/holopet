import { CubismMatrix44 } from './framework/math/cubismmatrix44';
import { Live2DModelWrapper } from './model';
import { ViewportTransform, ViewerOptions } from '../types';
import { DEFAULT_GRAPHICS, type GraphicsSettings, type GraphicsInfo } from '../graphics';
import { referenceZoom } from '../../petViewport';
import { drawableIdsForRegion, drawableTriangleHitScreen, isTouchDrawableVisible, type TouchRegion } from '../../touchRegions';

export interface ViewerRendererOptions {
  canvas: HTMLCanvasElement;
  onContextLost?: () => void;
  onContextRestored?: () => void;
  projectionReferenceSize?: number;
}

export class ViewerRenderer {
  private _canvas: HTMLCanvasElement;
  private _projectionReferenceSize?: number;
  private _gl: WebGLRenderingContext | null = null;
  private _model: Live2DModelWrapper | null = null;
  private _animFrameId: number | null = null;
  private _lastTime = 0;
  private _lastRenderTime = 0;
  private _targetFps = 0; // 0 = unthrottled (native vsync), or e.g. 30, 60
  private _isPaused = false;
  private _fps = 0;
  private _frameCount = 0;
  private _totalFrames = 0;
  private _fpsLastTime = 0;
  private _graphics: GraphicsSettings = { ...DEFAULT_GRAPHICS };
  private _touchIndexModel: ReturnType<Live2DModelWrapper['getModel']> | null = null;
  private _touchRegions: readonly TouchRegion[] = [];
  private _touchMeshSelection = '';
  private _touchDrawableIndices = new Map<string, number>();
  private _touchOverlay: HTMLCanvasElement | null = null;

  private _transform: ViewportTransform = {
    zoom: 1.0,
    panX: 0.0,
    panY: 0.0,
  };

  private _viewerOptions: ViewerOptions = {
    enableBreath: true,
    enableEyeBlink: true,
    enablePhysics: true,
  };

  private _onContextLostHandler: (e: Event) => void;
  private _onContextRestoredHandler: (e: Event) => void;
  private _onVisibilityChangeHandler: () => void;

  constructor(options: ViewerRendererOptions) {
    this._canvas = options.canvas;
    this._projectionReferenceSize = options.projectionReferenceSize;

    this._onContextLostHandler = (e: Event) => {
      e.preventDefault();
      console.warn('[ViewerRenderer] WebGL context lost');
      this.stop();
      if (options.onContextLost) options.onContextLost();
    };

    this._onContextRestoredHandler = () => {
      console.info('[ViewerRenderer] WebGL context restored');
      this.initGL();
      if (options.onContextRestored) options.onContextRestored();
    };

    this._onVisibilityChangeHandler = () => {
      if (document.hidden) {
        this._isPaused = true;
      } else {
        this._isPaused = false;
        this._lastTime = performance.now();
      }
    };

    this._canvas.addEventListener('webglcontextlost', this._onContextLostHandler, false);
    this._canvas.addEventListener('webglcontextrestored', this._onContextRestoredHandler, false);
    document.addEventListener('visibilitychange', this._onVisibilityChangeHandler, false);

    this.initGL();
  }

  private initGL(): void {
    const gl =
      this._canvas.getContext('webgl', {
        alpha: true,
        premultipliedAlpha: true,
        preserveDrawingBuffer: false,
      }) ||
      (this._canvas.getContext('experimental-webgl', {
        alpha: true,
        premultipliedAlpha: true,
        preserveDrawingBuffer: false,
      }) as WebGLRenderingContext | null);

    if (!gl) {
      throw new Error('WebGL is not supported in this environment');
    }

    this._gl = gl;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  public getGL(): WebGLRenderingContext {
    if (!this._gl) {
      this.initGL();
    }
    return this._gl!;
  }

  public setModel(model: Live2DModelWrapper | null): void {
    this._model = model;
    this.rebuildTouchDrawableIndices();
  }

  private rebuildTouchDrawableIndices(): void {
    const model = this._model?.isInitialized() ? this._model.getModel() : null;
    this._touchDrawableIndices.clear();
    this._touchIndexModel = model;
    if (!model) return;
    for (let i = 0; i < model.getDrawableCount(); i++) {
      this._touchDrawableIndices.set(model.getDrawableId(i).getString(), i);
    }
  }

  public setTouchRegions(regions: readonly TouchRegion[]): void {
    this._touchRegions = regions;
  }

  private touchRegions(): readonly TouchRegion[] {
    return this._touchRegions;
  }

  public getTouchDrawableIds(): string[] {
    this.ensureTouchDrawableIndices();
    return [...this._touchDrawableIndices.keys()];
  }

  public setTouchMeshSelection(id: string | null): void {
    this._touchMeshSelection = id || '';
  }

  private ensureTouchDrawableIndices(): void {
    const model = this._model?.isInitialized() ? this._model.getModel() : null;
    if (model !== this._touchIndexModel) this.rebuildTouchDrawableIndices();
  }

  public getModel(): Live2DModelWrapper | null {
    return this._model;
  }

  public setGraphics(settings: GraphicsSettings): void {
    this._graphics = { ...settings };
    this.setTargetFps(settings.fps);
    this.resize(this._canvas.clientWidth, this._canvas.clientHeight);
    this._model?.applyGraphics(this.getGL(), settings);
  }

  public getGraphicsInfo(): GraphicsInfo {
    const gl = this.getGL();
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    return {
      width: this._canvas.width, height: this._canvas.height,
      maxAnisotropy: ext ? gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1,
      maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
      hasMasks: this._model?.getModel()?.isUsingMasking() ?? false,
    };
  }

  public setTransform(transform: Partial<ViewportTransform>): void {
    this._transform = {
      ...this._transform,
      ...transform,
    };
  }

  public getTransform(): ViewportTransform {
    return { ...this._transform };
  }

  public setViewerOptions(options: Partial<ViewerOptions>): void {
    this._viewerOptions = {
      ...this._viewerOptions,
      ...options,
    };
  }

  public resetCamera(): void {
    this._transform = {
      zoom: 1.0,
      panX: 0.0,
      panY: 0.0,
    };
  }

  public fitView(): void {
    this._transform.panX = 0.0;
    this._transform.panY = 0.0;
    this._transform.zoom = 1.0;
  }

  public getFps(): number {
    return this._fps;
  }

  public hitTestTouchRegion(clientX: number, clientY: number): string | null {
    const wrapper = this._model;
    const canvas = this._canvas;
    if (!wrapper?.isInitialized() || !canvas.clientWidth || !canvas.clientHeight) return null;
    const model = wrapper.getModel();
    this.ensureTouchDrawableIndices();
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (x < 0 || y < 0 || x > canvas.clientWidth || y > canvas.clientHeight) return null;

    const proj = new CubismMatrix44();
    const aspect = canvas.clientWidth / canvas.clientHeight;
    if (canvas.clientWidth > canvas.clientHeight) proj.scale(1 / aspect, 1);
    else proj.scale(1, aspect);
    const zoom = this._projectionReferenceSize
      ? referenceZoom(this._transform.zoom, canvas.clientWidth, canvas.clientHeight, this._projectionReferenceSize)
      : this._transform.zoom;
    proj.scaleRelative(zoom, zoom);
    proj.translateRelative(this._transform.panX, this._transform.panY);
    const modelMatrix = wrapper.getModelMatrix();
    const project = (modelX: number, modelY: number): readonly [number, number] => {
      const clipX = proj.transformX(modelMatrix.transformX(modelX));
      const clipY = proj.transformY(modelMatrix.transformY(modelY));
      return [(clipX + 1) * canvas.clientWidth / 2, (1 - clipY) * canvas.clientHeight / 2];
    };

    const candidates: { name: string; order: number }[] = [];
    const renderOrder = model.getRenderOrders();
    const regions = this.touchRegions();
    // A mapping that references no existing ArtMesh (wrong model, typos) is void:
    // treat it as unmapped so the character never becomes undraggable.
    const mapped = regions.some(region => drawableIdsForRegion(region)
      .some(id => this._touchDrawableIndices.has(id)));
    if (!mapped) {
      // This character has no usable ArtMesh mapping, so the fallback rule applies:
      // every visible mesh is hittable and the click plays a random 一言 combination.
      // Adding any mapping switches the whole character back to strict mode.
      for (let index = 0; index < model.getDrawableCount(); index++) {
        if (!isTouchDrawableVisible(model.getDrawableDynamicFlagIsVisible(index), model.getDrawableOpacity(index))) continue;
        if (drawableTriangleHitScreen(x, y, model.getDrawableVertices(index), model.getDrawableVertexIndices(index), project)) {
          candidates.push({ name: model.getDrawableId(index).getString(), order: renderOrder[index] });
        }
      }
    } else {
      for (const region of regions) {
        for (const drawableId of drawableIdsForRegion(region)) {
          const index = this._touchDrawableIndices.get(drawableId) ?? -1;
          if (index < 0 || !isTouchDrawableVisible(model.getDrawableDynamicFlagIsVisible(index), model.getDrawableOpacity(index))) continue;
          if (drawableTriangleHitScreen(x, y, model.getDrawableVertices(index), model.getDrawableVertexIndices(index), project)) {
            candidates.push({ name: region.id, order: renderOrder[index] });
          }
        }
      }
    }
    if (!candidates.length) return null;
    candidates.sort((a, b) => b.order - a.order);
    return candidates[0].name;
  }

  public setTouchMeshOverlay(canvas: HTMLCanvasElement | null): void {
    this._touchOverlay = canvas;
  }

  private drawTouchMeshOverlay(projection: CubismMatrix44): void {
    const overlay = this._touchOverlay;
    const wrapper = this._model;
    if (!overlay || !wrapper?.isInitialized()) return;
    const width = this._canvas.clientWidth, height = this._canvas.clientHeight;
    if (!width || !height) return;
    if (overlay.width !== this._canvas.width || overlay.height !== this._canvas.height) {
      overlay.width = this._canvas.width;
      overlay.height = this._canvas.height;
    }
    const ctx = overlay.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(overlay.width / width, 0, 0, overlay.height / height, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const model = wrapper.getModel();
    this.ensureTouchDrawableIndices();
    const matrix = wrapper.getModelMatrix();
    const renderOrder = model.getRenderOrders();
    const drawables: { index: number; order: number }[] = [];
    const ids = this._touchMeshSelection
      ? [this._touchMeshSelection]
      : this.touchRegions().flatMap(region => [...drawableIdsForRegion(region)]);
    for (const id of ids) {
        const index = this._touchDrawableIndices.get(id) ?? -1;
        if (index >= 0 && isTouchDrawableVisible(model.getDrawableDynamicFlagIsVisible(index), model.getDrawableOpacity(index))) {
          drawables.push({ index, order: renderOrder[index] });
        }
    }
    drawables.sort((a, b) => a.order - b.order);
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = 'rgba(189, 22, 22, .82)';
    ctx.fillStyle = 'rgba(230, 42, 64, .11)';
    for (const { index } of drawables) {
      const vertices = model.getDrawableVertices(index), indices = model.getDrawableVertexIndices(index);
      for (let i = 0; i + 2 < indices.length; i += 3) {
        ctx.beginPath();
        for (let point = 0; point < 3; point++) {
          const vertex = indices[i + point] * 2;
          const clipX = projection.transformX(matrix.transformX(vertices[vertex]));
          const clipY = projection.transformY(matrix.transformY(vertices[vertex + 1]));
          const px = (clipX + 1) * width / 2;
          const py = (1 - clipY) * height / 2;
          if (point === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  public getGLInfo(): { vendor: string; renderer: string } {
    if (!this._gl) return { vendor: 'WebGL', renderer: 'WebGL' };
    try {
      const ext = this._gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) {
        return {
          vendor: this._gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || 'WebGL',
          renderer: this._gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || 'WebGL',
        };
      }
      return {
        vendor: this._gl.getParameter(this._gl.VENDOR) || 'WebGL',
        renderer: this._gl.getParameter(this._gl.RENDERER) || 'WebGL',
      };
    } catch {
      return { vendor: 'WebGL', renderer: 'WebGL' };
    }
  }

  public setTargetFps(fps: number): void {
    this._targetFps = fps > 0 ? fps : 0;
  }

  public getTargetFps(): number {
    return this._targetFps;
  }

  public setPaused(paused: boolean): void {
    this._isPaused = paused;
    if (!paused) {
      this._lastTime = performance.now();
      this._lastRenderTime = performance.now();
    }
  }

  public isPaused(): boolean {
    return this._isPaused;
  }

  /** Monotonic frame counter, unaffected by the per-second FPS reset. */
  public get totalFrames(): number {
    return this._totalFrames;
  }

  public start(): void {    if (this._animFrameId !== null) return;
    this._lastTime = performance.now();
    this._lastRenderTime = this._lastTime;
    this._fpsLastTime = this._lastTime;
    this._frameCount = 0;
    this._isPaused = false;

    const loop = (now: number) => {
      this._animFrameId = requestAnimationFrame(loop);

      if (this._isPaused) return;

      if (this._targetFps > 0) {
        const minInterval = 1000 / this._targetFps;
        if (now - this._lastRenderTime < minInterval - 2.0) {
          return;
        }
      }

      this._frameCount++;
      this._totalFrames++;
      if (now - this._fpsLastTime >= 500) {
        this._fps = Math.round((this._frameCount * 1000) / (now - this._fpsLastTime));
        this._frameCount = 0;
        this._fpsLastTime = now;
      }

      const deltaMs = this._lastRenderTime > 0 ? (now - this._lastRenderTime) : (now - this._lastTime);
      this._lastTime = now;
      this._lastRenderTime = now;
      // Clamp delta time to max 100ms to avoid huge step after pauses
      const deltaSec = Math.min(Math.max(deltaMs / 1000.0, 0.001), 0.1);

      this.render(deltaSec);
    };

    this._animFrameId = requestAnimationFrame(loop);
  }

  public stop(): void {
    if (this._animFrameId !== null) {
      cancelAnimationFrame(this._animFrameId);
      this._animFrameId = null;
    }
  }

  public render(deltaTime: number): void {
    const gl = this._gl;
    if (!gl) return;

    const width = this._canvas.width;
    const height = this._canvas.height;
    if (width === 0 || height === 0) return;

    gl.viewport(0, 0, width, height);
    gl.clearColor(0.0, 0.0, 0.0, 0.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (this._model && this._model.isInitialized()) {
      // 1. Update model motions, breathing, eye-blink, parameters
      this._model.updateModel(deltaTime, this._viewerOptions);

      // 2. Compute View-Projection matrix
      const proj = new CubismMatrix44();
      const aspect = width / height;
      if (width > height) {
        proj.scale(1.0 / aspect, 1.0);
      } else {
        proj.scale(1.0, aspect);
      }

      const zoom = this._projectionReferenceSize
        ? referenceZoom(this._transform.zoom, this._canvas.clientWidth,
          this._canvas.clientHeight, this._projectionReferenceSize)
        : this._transform.zoom;
      proj.scaleRelative(zoom, zoom);
      proj.translateRelative(this._transform.panX, this._transform.panY);

      // 3. Draw model
      this._model.drawModel(proj, [0, 0, width, height], null);
      this.drawTouchMeshOverlay(proj);
    } else if (this._touchOverlay) {
      const ctx = this._touchOverlay.getContext('2d');
      ctx?.clearRect(0, 0, this._touchOverlay.width, this._touchOverlay.height);
    }
  }

  public resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    const gl = this.getGL();
    const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
    const maxSize = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    const factor = Math.min(dpr * this._graphics.renderScale,
      Math.min(maxSize, viewport[0]) / width, Math.min(maxSize, viewport[1]) / height);
    const displayWidth = Math.max(1, Math.round(width * factor));
    const displayHeight = Math.max(1, Math.round(height * factor));

    if (this._canvas.width !== displayWidth || this._canvas.height !== displayHeight) {
      this._canvas.width = displayWidth;
      this._canvas.height = displayHeight;

      if (this._gl) {
        this._gl.viewport(0, 0, displayWidth, displayHeight);
      }
      if (this._model) {
        this._model.resize(displayWidth, displayHeight);
      }
    }
  }

  public dispose(): void {
    this.stop();

    this._canvas.removeEventListener('webglcontextlost', this._onContextLostHandler);
    this._canvas.removeEventListener('webglcontextrestored', this._onContextRestoredHandler);
    document.removeEventListener('visibilitychange', this._onVisibilityChangeHandler);

    if (this._model && this._gl) {
      this._model.disposeModel(this._gl);
      this._model = null;
    }

    this._gl = null;
  }
}
