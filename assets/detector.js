// A generic vertical HPGe detector with its nitrogen dewar, drawn with plain WebGL.
// index.html imports this file only when the visitor opens the detector window.
// Lengths are roughly centimetres; the drawing is for teaching and is not to scale.

// ===== Shapes =====
const RAD = Math.PI / 180;
const FRONT = 90 * RAD, OPENING = 120 * RAD;          // where the housing is cut, and how wide

// Corners [radius, height, rounding] of a cross-section -> a smooth outline
function outline(corners) {
    const out = [];
    corners.forEach(([x, y, round], i) => {
        if (!round) { out.push([x, y]); return; }
        const n = corners.length, a = corners[(i + n - 1) % n], b = corners[(i + 1) % n];
        const la = Math.hypot(a[0] - x, a[1] - y), lb = Math.hypot(b[0] - x, b[1] - y);
        const ua = [(a[0] - x) / la, (a[1] - y) / la], ub = [(b[0] - x) / lb, (b[1] - y) / lb];
        const half = Math.acos(Math.max(-1, Math.min(1, ua[0] * ub[0] + ua[1] * ub[1]))) / 2;
        const cut = Math.min(round / Math.tan(half), la * .49, lb * .49);
        const p = [x + ua[0] * cut, y + ua[1] * cut], q = [x + ub[0] * cut, y + ub[1] * cut];
        const steps = Math.max(3, Math.ceil((Math.PI - 2 * half) / (12 * RAD)));
        for (let k = 0; k <= steps; k++) {            // a quadratic curve is close enough to an arc here
            const t = k / steps, s = 1 - t;
            out.push([s * s * p[0] + 2 * s * t * x + t * t * q[0], s * s * p[1] + 2 * s * t * y + t * t * q[1]]);
        }
    });
    let area = 0;
    out.forEach((p, i) => { const q = out[(i + 1) % out.length]; area += p[0] * q[1] - q[0] * p[1]; });
    return area < 0 ? out.reverse() : out;            // counter-clockwise, so normals point outwards
}

function triangulate(poly) {
    const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const left = poly.map((_, i) => i), tris = [];
    let guard = left.length * left.length;
    while (left.length > 3 && guard--) {
        let clipped = false;
        for (let i = 0; i < left.length; i++) {
            const n = left.length, ia = left[(i + n - 1) % n], ib = left[i], ic = left[(i + 1) % n];
            const [a, b, c] = [poly[ia], poly[ib], poly[ic]], size = cross(a, b, c);
            if (size < -1e-9) continue;
            if (size > 1e-9 && left.some((k) => k !== ia && k !== ib && k !== ic
                && cross(a, b, poly[k]) > -1e-9 && cross(b, c, poly[k]) > -1e-9 && cross(c, a, poly[k]) > -1e-9)) continue;
            if (size > 1e-9) tris.push(ia, ib, ic);
            left.splice(i, 1);
            clipped = true;
            break;
        }
        if (!clipped) break;
    }
    if (left.length === 3) tris.push(...left);
    return tris;
}

// A turned solid. Vertices hold (radius, height, turn 0..1); the shader turns them,
// so the housing can open without rebuilding anything.
function lathe(corners, segments = 96) {
    const poly = outline(corners), n = poly.length, data = [], index = [], faces = [];
    const edge = poly.map((p, i) => {
        const q = poly[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l];
    });
    const blend = (e, f) => {                         // shade across gentle bends, keep sharp corners
        if (e[0] * f[0] + e[1] * f[1] < Math.cos(40 * RAD)) return e;
        const l = Math.hypot(e[0] + f[0], e[1] + f[1]);
        return [(e[0] + f[0]) / l, (e[1] + f[1]) / l];
    };
    poly.forEach((p, i) => {
        const q = poly[(i + 1) % n];
        if (p[0] < 1e-6 && q[0] < 1e-6) return;       // on the axis
        const np = blend(edge[i], edge[(i + n - 1) % n]), nq = blend(edge[i], edge[(i + 1) % n]), base = data.length / 6;
        for (let s = 0; s <= segments; s++) data.push(p[0], p[1], s / segments, np[0], np[1], 0, q[0], q[1], s / segments, nq[0], nq[1], 0);
        for (let s = 0; s < segments; s++) { const k = base + s * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    });
    const tris = triangulate(poly);
    [[0, -1], [1, 1]].forEach(([turn, side]) => {     // the two cut faces
        const base = data.length / 6;
        poly.forEach((p) => data.push(p[0], p[1], turn, 0, 0, side));
        tris.forEach((k) => faces.push(base + k));
    });
    return { data, index, faces, turned: true };
}

// A round tube along a smooth path through the points
function tube(points, radius, sides = 14, steps = 12) {
    const at = (i) => points[Math.max(0, Math.min(points.length - 1, i))], path = [], data = [], index = [];
    for (let i = 0; i < points.length - 1; i++) {
        for (let k = 0; k < steps || (i === points.length - 2 && k === steps); k++) {
            const t = k / steps, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
            path.push([0, 1, 2].map((j) => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)));
        }
    }
    let side = null;
    path.forEach((p, i) => {
        const dir = unit(sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)]));
        if (!side) side = unit(cross3(dir, Math.abs(dir[1]) > .9 ? [1, 0, 0] : [0, 1, 0]));
        side = unit(sub(side, dir.map((v) => v * dot(side, dir))));
        const up = cross3(dir, side);
        for (let s = 0; s <= sides; s++) {
            const a = s / sides * 2 * Math.PI, n = [0, 1, 2].map((j) => side[j] * Math.cos(a) + up[j] * Math.sin(a));
            data.push(p[0] + n[0] * radius, p[1] + n[1] * radius, p[2] + n[2] * radius, ...n);
        }
    });
    for (let i = 0; i < path.length - 1; i++) for (let s = 0; s < sides; s++) {
        const k = i * (sides + 1) + s, m = k + sides + 1;
        index.push(k, m, k + 1, k + 1, m, m + 1);
    }
    [0, path.length - 1].forEach((i) => {             // closed ends
        const n = unit(sub(path[i], path[i ? i - 1 : 1])), base = data.length / 6;
        data.push(...path[i], ...n);
        for (let s = 0; s <= sides; s++) data.push(...data.slice((i * (sides + 1) + s) * 6, (i * (sides + 1) + s) * 6 + 3), ...n);
        for (let s = 0; s < sides; s++) index.push(base, base + 1 + s, base + 2 + s);
    });
    return { data, index, faces: [], turned: false };
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const polar = (r, deg, y) => [r * Math.cos(deg * RAD), y, r * Math.sin(deg * RAD)];

// ===== The detector =====
// color, metal 0..1, rough 0..1, cut: colour of the cut face, whole: never cut open
const ALU = { color: [.80, .81, .83], metal: 1, rough: .38 };
const STEEL = { color: [.60, .63, .66], metal: 1, rough: .5 };
const BLACK = { color: [.035, .038, .042], metal: 0, rough: .5 };
const EMBER = [.86, .19, .03];

function build() {
    const parts = [
        // Dewar: outer flask, vacuum gap, inner flask, liquid nitrogen
        { part: 'dewar', ...STEEL, cut: EMBER, shape: lathe([[0, 0], [12, 0, 1.6], [12, 21, 5], [4.4, 24.6, 1.2], [4.4, 28], [4, 28], [4, 24.2, 1], [11.6, 20.7, 4.7], [11.6, .4, 1.3], [0, .4]]) },
        { part: 'dewar', ...STEEL, rough: .3, cut: EMBER, shape: lathe([[0, 2], [9.8, 2, 2], [9.8, 19.4, 4], [3.5, 22.6, 1], [3.5, 28], [3.2, 28], [3.2, 22.4, .9], [9.5, 19.2, 3.8], [9.5, 2.3, 1.8], [0, 2.3]]) },
        { part: 'dewar', ...STEEL, cut: EMBER, shape: lathe([[3.4, 27.6], [4.1, 27.6], [4.1, 28], [3.4, 28]]) },
        { part: 'nitrogen', color: [.30, .62, .86], metal: 0, rough: .12, cut: [.36, .68, .90], glow: .10, shape: lathe([[0, 2.35], [9.45, 2.35, 1.75], [9.45, 15], [1.95, 15], [1.95, 3.6], [0, 3.6]]) },
        { part: 'dewar', ...BLACK, cut: [.10, .105, .11], shape: lathe([[1.95, 28], [7, 28, .3], [7, 30.4, .5], [1.95, 30.4]]) },
        { part: 'dewar', color: [.72, .70, .66], metal: 0, rough: .9, cut: [.62, .60, .56], shape: lathe([[1.95, 23], [3.15, 23], [3.15, 28], [1.95, 28]]) },
        ...[205, 335].map((deg) => ({ part: 'dewar', ...ALU, shape: tube([polar(6, deg, 30.2), polar(6, deg, 31.5), polar(6, deg, 33)], .42) })),
        ...[-1, 1].map((s) => ({ part: 'dewar', ...ALU, shape: tube([[8 * s, 22.2, -2.6], [8.7 * s, 24.6, -2.3], [8.9 * s, 25.2, 0], [8.7 * s, 24.6, 2.3], [8 * s, 22.2, 2.6]], .36) })),
        // Cryostat: tube down into the nitrogen, copper cold finger inside it
        { part: 'finger', ...STEEL, cut: EMBER, shape: lathe([[0, 3.65], [1.9, 3.65, .3], [1.9, 37], [1.65, 37], [1.65, 3.95], [0, 3.95]]) },
        { part: 'finger', color: [.93, .42, .22], metal: 1, rough: .3, whole: true, shape: lathe([[0, 3.97], [1, 3.97, .1], [1, 41.2], [0, 41.2]]) },
        // Preamplifier housing, its boards and its cables
        { part: 'preamp', color: [.075, .08, .09], metal: .55, rough: .45, cut: EMBER, shape: lathe([[4.3, 30.4], [4.7, 30.4, .15], [4.7, 37, .15], [4.3, 37]]) },
        ...[32.6, 34.9].map((y) => ({ part: 'preamp', color: [.03, .20, .12], metal: 0, rough: .4, whole: true, shape: lathe([[2.05, y], [4.1, y], [4.1, y + .18], [2.05, y + .18]]) })),
        ...[[60, 32.78, .8], [84, 32.78, .5], [112, 32.78, 1], [70, 35.08, .6], [104, 35.08, .9], [124, 35.08, .5]].map(([deg, y, h]) => ({ part: 'preamp', color: [.55, .45, .25], metal: .7, rough: .4, shape: tube([polar(3.1, deg, y), polar(3.1, deg, y + h)], .3, 12, 1) })),
        ...[298, 314, 330].flatMap((deg, i) => [
            { part: 'preamp', ...ALU, shape: tube([polar(4.6, deg, 33.7), polar(6.3, deg, 33.7)], .46, 16, 1) },
            { part: 'preamp', ...(i === 1 ? { color: [.75, .17, .03], metal: 0, rough: .45 } : BLACK), shape: tube([polar(6.2, deg, 33.7), polar(8.4, deg, 33.6), polar(12, deg, 30.5), polar(13.4, deg, 22), polar(13.2, deg, 9), polar(14, deg, 1.6), polar(16.5, deg, .4), polar(18, deg, .35)], .3) },
        ]),
        // End cap, window, and what they protect
        { part: 'endcap', ...ALU, cut: EMBER, shape: lathe([[1.95, 37], [5, 37, .2], [5, 38.1, .2], [1.95, 38.1]]) },
        { part: 'endcap', ...ALU, cut: EMBER, shape: lathe([[4.2, 38.1], [4.5, 38.1], [4.5, 52, .55], [3.7, 52], [3.7, 51.7], [4.2, 51.7, .25]]) },
        { part: 'window', color: [.05, .053, .06], metal: .25, rough: .35, cut: EMBER, shape: lathe([[0, 51.7], [3.68, 51.7], [3.68, 51.9], [0, 51.9]]) },
        { part: 'holder', color: [.88, .74, .58], metal: 1, rough: .35, cut: [.80, .62, .42], shape: lathe([[0, 41.2], [3.35, 41.2, .2], [3.35, 49.6], [3.05, 49.6], [3.05, 42.2], [0, 42.2]]) },
        { part: 'holder', color: [.85, .84, .80], metal: 0, rough: .6, cut: [.85, .84, .80], shape: lathe([[.8, 42.2], [2.7, 42.2], [2.7, 43.58], [.8, 43.58]]) },
        { part: 'crystal', color: [.50, .54, .62], metal: 1, rough: .16, cut: [.44, .49, .60], shape: lathe([[.6, 43.6], [3, 43.6, .15], [3, 50.2, .9], [0, 50.2], [0, 48.4], [.6, 48.4, .45]]) },
        { part: 'contact', color: [1, .68, .22], metal: 1, rough: .25, whole: true, shape: lathe([[0, 42.6], [.28, 42.6], [.28, 45], [.5, 45.4], [.5, 47.8, .3], [0, 48]], 32) },
        { part: 'contact', color: [1, .68, .22], metal: 1, rough: .3, inner: true, shape: tube([[0, 42.9, .2], [.6, 42.5, 1.5], [1.1, 41, 2.5], [1.2, 38.5, 2.9], [1.2, 35.1, 2.9]], .09, 10) },
    ];
    return parts;
}

// Where each name points: side of the screen, height, and a point on the part
const NAMES = {
    window: { side: 1, y: 51.9, r: 2.4 },
    endcap: { side: -1, y: 45.5, r: 4.3 },
    preamp: { side: 1, y: 34.6, r: 4.4 },
    dewar: { side: -1, y: 12, r: 11.6 },
    crystal: { side: 1, at: polar(2, 30, 48.2) },
    contact: { side: -1, at: [0, 46.6, .5] },
    holder: { side: 1, at: polar(2.2, 30, 41.7) },
    finger: { side: -1, at: [0, 20, 1] },
    nitrogen: { side: 1, at: polar(6, 30, 9) },
};
const CLOSE_UP = { window: [47, 1.6], endcap: [45, 1.6], preamp: [36, 1.5], dewar: [18, 1.15], crystal: [46, 2], contact: [46, 2], holder: [45, 2], finger: [26, 1], nitrogen: [18, 1.15] };

// ===== Shaders =====
const VERTEX = `
attribute vec3 aPos, aNor;
uniform mat4 uView, uProj;
uniform float uTurned, uFrom, uSweep;
varying vec3 vNor, vPos, vObj;
varying float vInside;
void main() {
    vec3 p = aPos, n = aNor;
    vInside = 0.;
    if (uTurned > .5) {
        float a = uFrom + aPos.z * uSweep, c = cos(a), s = sin(a);
        p = vec3(aPos.x * c, aPos.y, aPos.x * s);
        n = vec3(aNor.x * c, aNor.y, aNor.x * s) + aNor.z * vec3(-s, 0., c);
        vInside = aNor.x < -.3 ? 1. : 0.;
    }
    vec4 v = uView * vec4(p, 1.);
    vObj = p;
    vPos = v.xyz;
    vNor = mat3(uView) * n;
    gl_Position = uProj * v;
}`;
// The room is lit for the viewer, not the model: a tall soft box on the left, a warm rim on the right
const FRAGMENT = `
precision highp float;
varying vec3 vNor, vPos, vObj;
varying float vInside;
uniform vec3 uColor;
uniform float uMetal, uRough, uGlow, uPick, uDim;
float strip(float a, float centre, float half_, float soft) { return smoothstep(half_ + soft, half_, abs(a - centre)); }
vec3 room(vec3 r, float rough) {
    float soft = .12 + rough * 1.1, a = atan(r.x, r.z);
    vec3 c = mix(vec3(.035, .038, .042), vec3(.40, .43, .46), smoothstep(-.6, 1., r.y));
    c += vec3(1.9, 1.95, 2.) * strip(a, -1.05, .34, soft) * smoothstep(-1.1, .1, r.y) / (1. + rough);
    c += vec3(1.5, .95, .62) * strip(a, 2.1, .16, soft * .8) / (1. + rough);
    c += vec3(1.2) * smoothstep(.55, 1., r.y);
    return c;
}
void main() {
    vec3 n = normalize(vNor), v = normalize(-vPos);
    float f = pow(1. - max(dot(n, v), 0.), 5.);
    vec3 seen = room(reflect(-v, n), uRough);
    vec3 key = normalize(vec3(-.55, .65, .6));
    float soft = max(dot(n, key), 0.) * .95 + max(dot(n, normalize(vec3(.8, .1, .3))), 0.) * .22 + .20 + .14 * n.y;
    float turned = 1. + .035 * sin(vObj.y * 47.) * sin(vObj.y * 13.7) * uMetal * uRough * 2.;   // lathe marks
    vec3 metal = uColor * (seen * .82 + soft * .32) * turned;
    vec3 plain = uColor * soft + seen * (.035 + .5 * f) * (1. - uRough * .7);
    vec3 c = mix(plain, metal, uMetal) + uColor * uGlow;
    c *= mix(1., .55, vInside);
    c = mix(c, c * .42, uDim);
    c += vec3(.95, .30, .06) * uPick * (.10 + .9 * pow(1. - max(dot(n, v), 0.), 2.));
    c = c * (1. + c * .16) / (1. + c * .62);
    gl_FragColor = vec4(pow(c, vec3(1. / 2.2)), 1.);
}`;
const SHADOW_V = 'attribute vec3 aPos; uniform mat4 uView, uProj; varying vec2 vAt; void main() { vAt = aPos.xz; gl_Position = uProj * uView * vec4(aPos, 1.); }';
const SHADOW_F = 'precision mediump float; varying vec2 vAt; void main() { float d = length(vAt); float a = .42 * smoothstep(21., 9., d); gl_FragColor = vec4(0., 0., 0., a); }';

function program(gl, vertex, fragment) {
    const p = gl.createProgram();
    [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].forEach(([type, source]) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, source);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
    });
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.bindAttribLocation(p, 1, 'aNor');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const at = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const { name } = gl.getActiveUniform(p, i);
        at[name] = gl.getUniformLocation(p, name);
    }
    return { p, at };
}

// ===== The view =====
// stage holds a <canvas>, an <svg> for the lines, and one button[data-part] per name.
// Throws when the browser has no WebGL.
export function createDetector(stage, { onPick }) {
    const canvas = stage.querySelector('canvas'), lines = stage.querySelector('svg');
    const names = [...stage.querySelectorAll('[data-part]')];
    const gl = canvas.getContext('webgl', { antialias: true, alpha: true });
    if (!gl) throw new Error('no WebGL');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const main = program(gl, VERTEX, FRAGMENT), shade = program(gl, SHADOW_V, SHADOW_F);

    const buffer = (type, values) => {
        const b = gl.createBuffer();
        gl.bindBuffer(type, b);
        gl.bufferData(type, values, gl.STATIC_DRAW);
        return b;
    };
    const meshes = build().map(({ shape, ...m }) => ({
        ...m, turned: shape.turned, count: shape.index.length, faces: shape.faces.length, pick: 0, dim: 0,
        points: buffer(gl.ARRAY_BUFFER, new Float32Array(shape.data)),
        order: buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([...shape.index, ...shape.faces])),
    }));
    const floor = buffer(gl.ARRAY_BUFFER, new Float32Array([-24, 0, -24, 24, 0, -24, -24, 0, 24, 24, 0, 24]));

    const WHOLE = { y: 25.4, zoom: 1 };
    const now = { yaw: -.6, pitch: .2, open: 0, ...WHOLE }, goal = { ...now };
    let width = 0, height = 0, picked = null, opened = false, touched = false, active = false, frame = 0, last = 0;
    let view = null, proj = null, reach = 1;

    const camera = () => {
        const tan = Math.tan(12 * RAD), fit = Math.max(1, .60 / (width / height));
        const far = 29.4 / tan * fit / now.zoom, c = Math.cos(now.pitch);
        const back = [Math.sin(now.yaw) * c, Math.sin(now.pitch), Math.cos(now.yaw) * c];
        const eye = [back[0] * far, now.y + back[1] * far, back[2] * far];
        const right = unit(cross3([0, 1, 0], back)), up = cross3(back, right);
        view = [right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0, -dot(right, eye), -dot(up, eye), -dot(back, eye), 1];
        const n = far * .3, f = far * 2.2, k = 1 / tan;
        proj = [k * height / width, 0, 0, 0, 0, k, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0];
        reach = height / 2 * k / far;                     // pixels per centimetre at the axis
        return right;
    };
    const project = ([x, y, z]) => {
        const e = [0, 1, 2].map((i) => view[i] * x + view[i + 4] * y + view[i + 8] * z + view[i + 12]);
        return [width / 2 + e[0] / -e[2] * proj[5] * height / 2, height / 2 - e[1] / -e[2] * proj[5] * height / 2];
    };

    const paint = () => {
        const right = camera();
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);

        gl.useProgram(shade.p);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.uniformMatrix4fv(shade.at.uView, false, view);
        gl.uniformMatrix4fv(shade.at.uProj, false, proj);
        gl.bindBuffer(gl.ARRAY_BUFFER, floor);
        gl.enableVertexAttribArray(0);
        gl.disableVertexAttribArray(1);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.depthMask(true);
        gl.disable(gl.BLEND);

        const u = main.at, wedge = now.open * OPENING;
        gl.useProgram(main.p);
        gl.enableVertexAttribArray(1);
        gl.uniformMatrix4fv(u.uView, false, view);
        gl.uniformMatrix4fv(u.uProj, false, proj);
        meshes.forEach((m) => {
            if (m.inner && now.open < .02) return;
            const cut = m.whole ? 0 : wedge;
            gl.bindBuffer(gl.ARRAY_BUFFER, m.points);
            gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
            gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.order);
            gl.uniform1f(u.uTurned, m.turned ? 1 : 0);
            gl.uniform1f(u.uFrom, FRONT + cut / 2);
            gl.uniform1f(u.uSweep, 2 * Math.PI - cut);
            gl.uniform3fv(u.uColor, m.color);
            gl.uniform1f(u.uMetal, m.metal);
            gl.uniform1f(u.uRough, m.rough);
            gl.uniform1f(u.uGlow, m.glow || 0);
            gl.uniform1f(u.uPick, m.pick);
            gl.uniform1f(u.uDim, m.dim);
            gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
            if (m.faces && cut > .01) {
                gl.uniform3fv(u.uColor, m.cut || m.color);
                gl.uniform1f(u.uMetal, m.part === 'crystal' ? .5 : 0);
                gl.uniform1f(u.uRough, .5);
                gl.drawElements(gl.TRIANGLES, m.faces, gl.UNSIGNED_SHORT, m.count * 2);
            }
        });
        place(right);
    };

    // Names sit beside the detector, each with a line to its part
    const place = (right) => {
        const facing = Math.cos(now.yaw) > .35, shown = [];
        lines.replaceChildren();
        names.forEach((b) => {
            const n = NAMES[b.dataset.part], inside = !!n.at;
            b.hidden = inside !== opened;
            if (b.hidden) return;
            const at = n.at || [right[0] * n.r * n.side, n.y, right[2] * n.r * n.side];
            const [x, y] = project(at), [axis] = project([0, at[1], 0]);
            const seen = y > 4 && y < height - 4, away = inside && !facing;
            b.style.visibility = seen ? '' : 'hidden';
            b.classList.toggle('away', away);
            if (!seen) return;
            const body = (at[1] < 26 ? 12.4 : 5.4) * reach, w = b.offsetWidth, gap = 16;
            const edge = n.side > 0 ? Math.min(axis + body + gap, width - w - 6) : Math.max(axis - body - gap, w + 6);
            shown.push({ b, x, y, w, edge, away, side: n.side, h: b.offsetHeight, top: 0 });
        });
        // Names never cover one another; on very narrow screens the two sides share the height
        (width < 330 ? [shown] : [-1, 1].map((s) => shown.filter((o) => o.side === s))).forEach((column) => {
            column.sort((a, b) => a.y - b.y);
            let free = 4;
            column.forEach((o) => { o.top = Math.max(free, o.y - o.h / 2); free = o.top + o.h + 4; });
            let floor = height - 4;
            column.reverse().forEach((o) => { o.top = Math.min(o.top, floor - o.h); floor = o.top - 4; });
        });
        shown.forEach(({ b, x, y, w, h, edge, top, side, away }) => {
            b.style.transform = `translate(${side > 0 ? edge : edge - w}px, ${top}px)`;
            if (away) return;
            const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            line.setAttribute('d', `M${edge} ${top + h / 2}L${x} ${y}m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0`);
            if (b.dataset.part === picked) line.classList.add('on');
            lines.append(line);
        });
    };

    const tick = (time) => {
        frame = 0;
        if (!active) return;
        const step = Math.min(50, time - (last || time)), pull = still ? 1 : 1 - Math.exp(-step / 130);
        last = time;
        const turning = !touched && !opened && !still;
        if (turning) goal.yaw += step * .00022;
        let left = 0;
        ['yaw', 'pitch', 'open', 'y', 'zoom'].forEach((k) => { now[k] += (goal[k] - now[k]) * pull; left += Math.abs(goal[k] - now[k]); });
        meshes.forEach((m) => {
            const p = picked === m.part ? 1 : 0, d = picked && !p ? 1 : 0;
            m.pick += (p - m.pick) * pull;
            m.dim += (d - m.dim) * pull;
            left += Math.abs(p - m.pick) + Math.abs(d - m.dim);
        });
        paint();
        if (turning || left > .004) wake(); else last = 0;
    };
    const wake = () => { if (active) frame = frame || requestAnimationFrame(tick); };
    // The shortest way round to an angle
    const face = (yaw) => { goal.yaw = yaw + Math.round((now.yaw - yaw) / (2 * Math.PI)) * 2 * Math.PI; };

    const pick = (part) => {
        picked = part;
        touched = true;
        const [y, zoom] = part ? CLOSE_UP[part] : [WHOLE.y, WHOLE.zoom];
        goal.y = y;
        goal.zoom = zoom;
        if (part && opened && Math.cos(goal.yaw) < .6) face(-.3);
        names.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.part === part)));
        onPick(part);
        wake();
    };
    const open = (on) => {
        opened = on;
        goal.open = on ? 1 : 0;
        goal.pitch = on ? .24 : .2;
        if (on) face(-.3);
        pick(null);
    };
    const turn = (by, tilt = 0) => {
        touched = true;
        goal.yaw += by;
        goal.pitch = Math.max(-.05, Math.min(.85, goal.pitch + tilt));
        wake();
    };

    names.forEach((b) => b.addEventListener('click', () => pick(b.dataset.part === picked ? null : b.dataset.part)));
    let grip = null;
    canvas.addEventListener('pointerdown', (e) => { grip = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
        if (!grip) return;
        turn((e.clientX - grip[0]) * -.009, e.pointerType === 'mouse' ? (e.clientY - grip[1]) * .006 : 0);
        grip = [e.clientX, e.clientY];
    });
    ['pointerup', 'pointercancel'].forEach((type) => canvas.addEventListener(type, () => { grip = null; }));
    canvas.addEventListener('keydown', (e) => {
        const by = { ArrowLeft: [.2, 0], ArrowRight: [-.2, 0], ArrowUp: [0, .1], ArrowDown: [0, -.1] }[e.key];
        if (!by) return;
        e.preventDefault();
        turn(...by);
    });

    new ResizeObserver(() => {
        if (!stage.clientWidth) return;
        const sharp = Math.min(2, devicePixelRatio || 1);
        width = stage.clientWidth;
        height = stage.clientHeight;
        canvas.width = width * sharp;
        canvas.height = height * sharp;
        lines.setAttribute('viewBox', `0 0 ${width} ${height}`);
        if (active) paint();
    }).observe(stage);

    return {
        open, pick, wake,
        get opened() { return opened; },
        start() { active = true; last = 0; wake(); },
        stop() { active = false; },
    };
}
