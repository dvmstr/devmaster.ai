/** Le strict nécessaire de calcul 3D, en matrices 4×4 rangées par colonnes (l'ordre de CSS matrix3d et de WebGL). */
const rad = Math.PI / 180;

export interface Pose { x: number; y: number; z: number; rx: number; ry: number; rz: number; s: number }

/** translate3d · rotateX · rotateY · rotateZ · scale3d, dans cet ordre, comme une liste de transformations CSS. */
export function matrix(p: Pose) {
  const [a, b, c] = [p.rx * rad, p.ry * rad, p.rz * rad];
  const [sx, cx, sy, cy, sz, cz] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(c), Math.cos(c)];
  // R = Rx · Ry · Rz
  const r = [
    cy * cz, sx * sy * cz + cx * sz, -cx * sy * cz + sx * sz,
    -cy * sz, -sx * sy * sz + cx * cz, cx * sy * sz + sx * cz,
    sy, -sx * cy, cx * cy,
  ] as const;
  const s = p.s;
  const world = new Float32Array([r[0] * s, r[1] * s, r[2] * s, 0, r[3] * s, r[4] * s, r[5] * s, 0, r[6] * s, r[7] * s, r[8] * s, 0, p.x, p.y, p.z, 1]);
  const i = 1 / s;
  const back = (k: 0 | 3 | 6) => -(r[k] * p.x + r[k + 1]! * p.y + r[k + 2]! * p.z) * i;
  const inverse = new Float32Array([r[0] * i, r[3] * i, r[6] * i, 0, r[1] * i, r[4] * i, r[7] * i, 0, r[2] * i, r[5] * i, r[8] * i, 0, back(0), back(3), back(6), 1]);
  return { world, inverse, rot: new Float32Array(r) };
}

/** Un ressort par valeur : on change la cible, le mouvement garde son élan. */
export class Spring {
  v = 0;
  constructor(public x: number, public to = x, public k = 90, public c = 15) {}
  step(dt: number) {
    this.v += (-this.k * (this.x - this.to) - this.c * this.v) * dt;
    this.x += this.v * dt;
  }
  set(x: number) {
    this.x = this.to = x;
    this.v = 0;
  }
  get still() {
    return Math.abs(this.x - this.to) < 0.0015 && Math.abs(this.v) < 0.004;
  }
}
