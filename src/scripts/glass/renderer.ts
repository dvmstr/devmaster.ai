import { FRAGMENT, MAX, VERTEX } from "./shader";

/** Une plaque telle que le verre la dessine : centre, demi-tailles, étage du dessus, épaisseur, matière. */
export interface Slab { x: number; y: number; w: number; h: number; z: number; t: number; r: number; on: number; solid: number; color: readonly number[] }
export interface Frame {
  /** Centre de la scène, en pixels de la page ; pixels par unité. */
  cx: number; cy: number; unit: number; cam: number;
  world: Float32Array; inverse: Float32Array; rot: Float32Array;
  slabs: Slab[]; glow: readonly number[]; glow2: readonly number[]; light: number; energy: number;
  /** Le titre à l'écran, en pixels : le verre le déforme. */
  text: readonly [x: number, y: number, w: number, h: number]; textK: number;
}

/**
 * Le dessin du verre. Le canevas est transparent partout où il n'y a pas de verre, et seul le rectangle qui contient
 * l'objet est calculé. `keep` garde l'image pour les captures d'écran. Rend `null` si le navigateur ne sait pas le faire : la scène en CSS prend alors le relais.
 */
export function createRenderer(canvas: HTMLCanvasElement, keep = false) {
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, preserveDrawingBuffer: keep, powerPreference: "high-performance" });
  if (!gl) return null;
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  const known = new Map<string, WebGLUniformLocation | null>();
  const u = (name: string) => {
    if (!known.has(name)) known.set(name, gl.getUniformLocation(program, name));
    return known.get(name)!;
  };
  const rect = new Float32Array(MAX * 4), geo = new Float32Array(MAX * 4), mat = new Float32Array(MAX * 4);

  return {
    /** Prêt quand le navigateur a fini de compiler, sans bloquer la page ; lève une erreur si la carte refuse. */
    async ready() {
      while (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 16));
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const why = gl.getAttachedShaders(program)?.map((s) => gl.getShaderInfoLog(s)).join("\n");
        throw new Error(`glass: ${why || gl.getProgramInfoLog(program)}`);
      }
      gl.useProgram(program);
      gl.bindVertexArray(gl.createVertexArray());
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.uniform1i(u("uText"), 0);
      gl.enable(gl.SCISSOR_TEST);
    },
    text(source: HTMLCanvasElement) {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, source);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    },
    lost: () => gl.isContextLost(),
    /** Attend la fin réelle du calcul (mesures seulement). */
    finish: () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)),
    /** `scale` : pixels du canevas par pixel de la page ; `samples` : rayons par pixel (1 en mouvement, 4 à l'arrêt). */
    draw(f: Frame, scale: number, samples: number) {
      const w = canvas.width, h = canvas.height;
      gl.viewport(0, 0, w, h);
      gl.scissor(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const slabs = f.slabs.filter((s) => s.on > 0.004).sort((a, b) => b.z - a.z);
      if (!slabs.length) return;
      const min = [1e3, 1e3, 1e3], max = [-1e3, -1e3, -1e3];
      slabs.forEach((s, i) => {
        rect.set([s.x, s.y, s.w, s.h], i * 4);
        geo.set([s.z, s.t, s.r, s.on], i * 4);
        mat.set(s.color, i * 4);
        mat[i * 4 + 3] = s.solid;
        [s.x - s.w, s.y - s.h, s.z - s.t].forEach((v, k) => (min[k] = Math.min(min[k]!, v)));
        [s.x + s.w, s.y + s.h, s.z].forEach((v, k) => (max[k] = Math.max(max[k]!, v)));
      });

      // Le rectangle de l'écran qui contient l'objet.
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      const m = f.world;
      for (let c = 0; c < 8; c++) {
        const p = [c & 1 ? max[0]! : min[0]!, c & 2 ? max[1]! : min[1]!, c & 4 ? max[2]! : min[2]!] as const;
        const at = (k: 0 | 1 | 2) => m[k]! * p[0] + m[k + 4]! * p[1] + m[k + 8]! * p[2] + m[k + 12]!;
        const near = f.cam - at(2);
        if (near < 4) { [x0, y0, x1, y1] = [0, 0, Infinity, Infinity]; break; }
        const k = (f.cam / near) * f.unit;
        const [px, py] = [f.cx + at(0) * k, f.cy + at(1) * k];
        [x0, y0, x1, y1] = [Math.min(x0, px), Math.min(y0, py), Math.max(x1, px), Math.max(y1, py)];
      }
      const l = Math.max(0, Math.floor(x0 * scale) - 2), t = Math.max(0, Math.floor(y0 * scale) - 2);
      const r = Math.min(w, Math.ceil(x1 * scale) + 2), b = Math.min(h, Math.ceil(y1 * scale) + 2);
      if (r <= l || b <= t) return;
      gl.scissor(l, h - b, r - l, b - t);

      gl.uniform2f(u("uRes"), w, h);
      gl.uniform2f(u("uCenter"), f.cx * scale, f.cy * scale);
      gl.uniform1f(u("uU"), f.unit * scale);
      gl.uniform1f(u("uCam"), f.cam);
      gl.uniform1f(u("uEnergy"), f.energy);
      gl.uniform1f(u("uLight"), f.light);
      gl.uniformMatrix4fv(u("uInv"), false, f.inverse);
      gl.uniformMatrix4fv(u("uWorld"), false, f.world);
      gl.uniformMatrix3fv(u("uRot"), false, f.rot);
      gl.uniform1i(u("uN"), slabs.length);
      gl.uniform1i(u("uSamples"), samples);
      gl.uniform4fv(u("uRect"), rect);
      gl.uniform4fv(u("uGeo"), geo);
      gl.uniform4fv(u("uMat"), mat);
      gl.uniform3fv(u("uGlow"), f.glow);
      gl.uniform3fv(u("uGlow2"), f.glow2);
      gl.uniform3fv(u("uMin"), min);
      gl.uniform3fv(u("uMax"), max);
      gl.uniform4f(u("uTextBox"), f.text[0] * scale, f.text[1] * scale, f.text[2] * scale, f.text[3] * scale);
      gl.uniform1f(u("uTextK"), f.textK);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
export type Renderer = NonNullable<ReturnType<typeof createRenderer>>;
