/* The night side of the earth, drawn by the graphics card. One picture, two moods. */
import night from "../art/night.webp";

export type View = { x: number; y: number; r: number; lng: number; lat: number; roll: number; tilt: number };
export type Vec = [number, number, number];

const RAD = Math.PI / 180;
export const unit = (lat: number, lng: number): Vec => [Math.cos(lat * RAD) * Math.sin(lng * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lng * RAD)];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The three directions of the screen, in the earth's own coordinates. */
export function axes(v: View): [Vec, Vec, Vec] {
  const m = unit(v.lat, v.lng);
  const east: Vec = [Math.cos(v.lng * RAD), 0, -Math.sin(v.lng * RAD)];
  const north: Vec = [m[1] * east[2] - m[2] * east[1], m[2] * east[0] - m[0] * east[2], m[0] * east[1] - m[1] * east[0]];
  const [c, s] = [Math.cos(v.roll), Math.sin(v.roll)], [ct, st] = [Math.cos(v.tilt), Math.sin(v.tilt)];
  const mix = (a: Vec, ka: number, b: Vec, kb: number): Vec => [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb];
  const right = mix(east, c, north, s), up = mix(north, c, east, -s);
  return [right, mix(up, ct, m, st), mix(m, ct, up, -st)];
}

/** Where a point lands on the screen. "seen" is false behind the earth. */
export function project(p: Vec, high: number, v: View, a: [Vec, Vec, Vec]) {
  const x = dot(p, a[0]) * high, y = dot(p, a[1]) * high, z = dot(p, a[2]) * high;
  return { x: v.x + x * v.r, y: v.y - y * v.r, z, seen: z > 0 || x * x + y * y > 1 };
}

const VERTEX = `#version 300 es
in vec2 at; void main() { gl_Position = vec4(at, 0., 1.); }`;
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D map; uniform vec2 size, mid; uniform float r, midnight, watch, time, lod, alarm; uniform mat3 turn; uniform vec4 hand;
out vec4 color;
const float PI = 3.14159265;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
vec3 globe(vec3 n, float z, vec2 p) {
  vec3 w = turn * n;
  float lat = asin(clamp(w.y, -1., 1.)), lng = atan(w.x, w.z);
  vec2 uv = vec2(lng / (2. * PI) + .5, .5 - lat / PI);
  vec3 t = textureLod(map, uv, lod).rgb;
  // Degrees since midnight went past. Behind the line it is already the new year.
  float past = mod(lng / PI * 180. - midnight + 540., 360.) - 180.;
  float done = smoothstep(-3., 5., past);
  float line = exp(-past * past * 1.4);
  if (watch > .5) {
    float row = floor(lat / PI * 180. / 1.5 + .5) * 1.5, stepx = 1.5 / max(.12, cos(row * PI / 180.));
    float col = floor(lng / PI * 180. / stepx + .5) * stepx;
    float ground = textureLod(map, vec2(col / 360. + .5, .5 - row / 180.), 3.).g;
    vec2 off = vec2((lng / PI * 180. - col) * cos(lat), lat / PI * 180. - row) / 1.5;
    float ink = smoothstep(.08, -.02, length(off) - .33 * sqrt(ground)) * step(.35, ground);
    vec3 cream = vec3(.93, .9, .83);
    vec2 g = abs(fract(vec2(lng, lat) / PI * 12. + .5) - .5) * vec2(cos(lat), 1.);
    float net = smoothstep(.012, .0, min(g.x, g.y)) * .1;
    return vec3(.055, .047, .05) + cream * (ink * (.16 + .74 * pow(z, .8)) * mix(.55, 1., done) + net * z) + mix(cream, vec3(.89, .02, .07), alarm) * line * .55 * z;
  }
  vec3 sea = mix(vec3(.012, .02, .07), vec3(.02, .035, .12), z);
  vec3 ground = mix(vec3(.035, .045, .13), vec3(.075, .07, .17), z);
  vec3 base = mix(sea, ground, t.g);
  float flicker = .86 + .14 * sin(time * 2. + hash(floor(uv * vec2(900., 450.))) * 40.);
  vec3 gold = mix(vec3(1., .5, .16), vec3(1., .9, .66), smoothstep(.15, .8, t.r));
  vec3 silver = mix(vec3(.36, .46, .95), vec3(.85, .88, 1.), smoothstep(.15, .8, t.r));
  vec3 lights = mix(silver * .8, gold * 1.5, done) * pow(t.r, 1.15) * 2.7 * flicker;
  lights += mix(vec3(.12, .16, .5), vec3(1., .42, .14), done) * t.b * t.b * .95;
  vec3 rim = mix(vec3(.2, .34, 1.), vec3(1., .35, .62), smoothstep(-.4, .7, p.x)) * pow(1. - z, 3.2) * 1.15;
  return base + lights * smoothstep(0., .32, z) + vec3(1., .72, .4) * line * .32 * z + rim;
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 p = vec2(px.x - mid.x, mid.y - px.y) / r;
  float d = length(p), edge = fwidth(d) * 1.2;
  vec3 sky;
  float out_ = max(d - 1., 0.);
  if (watch > .5) {
    sky = vec3(.055, .047, .05) + vec3(.93, .9, .83) * (smoothstep(edge * 1.6, 0., abs(d - 1.)) * .5 + exp(-out_ * 14.) * .05);
  } else {
    float h = px.y / size.y;
    sky = mix(vec3(.018, .016, .06), vec3(.1, .045, .17), pow(h, 1.5));
    vec2 cell = floor(px / 3.); float s = hash(cell);
    sky += vec3(.8, .85, 1.) * step(.9975, s) * (.25 + .6 * hash(cell + 7.)) * (.6 + .4 * sin(time * 1.7 + s * 9000.)) * (1. - h);
    sky += mix(vec3(.22, .32, 1.), vec3(1., .3, .55), smoothstep(-.5, .8, p.x)) * (exp(-out_ * 9.) * .62 + exp(-out_ * 2.6) * .24);
  }
  float z = sqrt(max(0., 1. - d * d));
  vec3 c = mix(d < 1. ? globe(vec3(p, z), z, p) : sky, sky, smoothstep(1. - edge, 1., d));
  c += (hash(px + fract(time)) - .5) * .018;
  // Printer's dots around the pointer: the land under them changes colour.
  if (hand.w > .01 && d < 1.) {
    vec2 cell = (floor(px / hand.z) + .5) * hand.z;
    float near = max(0., 1. - length(cell - hand.xy) / (hand.z * 15.));
    float dot_ = smoothstep(hand.z * .62 * sqrt(near) + 1., hand.z * .62 * sqrt(near) - .5, length(px - cell)) * step(.02, near) * hand.w;
    float bright = dot(c, vec3(.3, .5, .2));
    vec3 other = watch > .5 ? vec3(.89, .02, .07) * (.25 + bright * 1.3) : mix(vec3(.2, .1, .62), vec3(1., .3, .62), clamp(bright * 2.2, 0., 1.)) * (.42 + bright * 1.5) + vec3(1., .75, .3) * bright * bright * 1.6;
    c = mix(c, other, dot_);
  }
  color = vec4(c, 1.);
}`;

/** Prepares the canvas and gives back a function that draws one frame, or null without WebGL. */
export function earth(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false });
  if (!gl) return null;
  const program = gl.createProgram()!;
  for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, text); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program); gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(gl.getAttribLocation(program, "at")); gl.vertexAttribPointer(gl.getAttribLocation(program, "at"), 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array(3));
  const picture = new Image();
  picture.onload = () => {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, picture);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  picture.src = night;
  const u = (name: string) => gl.getUniformLocation(program, name);
  const at = { size: u("size"), mid: u("mid"), r: u("r"), midnight: u("midnight"), watch: u("watch"), time: u("time"), lod: u("lod"), alarm: u("alarm"), turn: u("turn"), hand: u("hand") };

  return (v: View, a: [Vec, Vec, Vec], o: { midnight: number; watch: boolean; time: number; alarm: number; scale: number; hand: { x: number; y: number; on: number } }) => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(at.size, canvas.width, canvas.height);
    gl.uniform2f(at.mid, v.x * o.scale, v.y * o.scale);
    gl.uniform1f(at.r, v.r * o.scale);
    gl.uniform1f(at.midnight, o.midnight); gl.uniform1f(at.watch, o.watch ? 1 : 0); gl.uniform1f(at.time, o.time % 1000); gl.uniform1f(at.alarm, o.alarm);
    gl.uniform4f(at.hand, o.hand.x * o.scale, o.hand.y * o.scale, 9 * o.scale, o.hand.on);
    gl.uniform1f(at.lod, Math.max(0, Math.log2(4096 / (2 * Math.PI * v.r * o.scale))));
    gl.uniformMatrix3fv(at.turn, false, a.flat());
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}
