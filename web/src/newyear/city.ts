/* The New Year city: about nine thousand buildings, a clock standing behind them, and fireworks.
   Everything is drawn here from numbers. There are no pictures or models to load. */
import * as T from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

export type Mood = "ready" | "calling" | "connected" | "broken";
/** How much of the city is lit, and how close the camera is to Mum's window. */
const MOODS: Record<Mood, { power: number; near: number }> = {
  ready: { power: 1, near: 0 }, calling: { power: 1, near: 1 }, connected: { power: 1.35, near: 0 }, broken: { power: 0, near: 0 },
};
const CELL_X = 2.15, CELL_Y = 2.85;
const HOME = { x: 84, z: -70, w: CELL_X * 14, h: CELL_Y * 30 + 1.2, d: 30 };
const WINDOW = new T.Vector3(HOME.x + CELL_X * 0.5, CELL_Y * 21.5, HOME.z + HOME.d / 2 + 0.12);
const SHELLS = 6;

const NOISE = `float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }`;
/** Power spreads out from Mum's window, street by street, both when it goes and when it comes back. */
const POWER = `uniform float uFrom,uTo,uWave,uTime; uniform vec2 uHome;
 float power(vec2 at,float r){ float key=distance(at,uHome)/3600.*.75+r*.2; float s=uWave*1.25-key; float p=mix(uFrom,uTo,smoothstep(0.,.05,s));
  return s>0.&&s<.07&&uWave<1. ? p*step(.45,fract(sin(floor(uTime*22.)+r*90.)*437.5)) : p; }`;

/** A fixed list of "random" numbers, so the city is the same every time. */
let seed = 77;
const R = (a = 0, b = 1) => a + (b - a) * ((seed = (seed * 16807) % 2147483647) / 2147483647);
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export async function buildCity(still: boolean) {
  await document.fonts.load("800 condensed 100px 'Archivo Variable'", "0123456789:");
  const renderer = new T.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  renderer.toneMapping = T.NoToneMapping;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(24, 1, 60, 6000);
  const shared = {
    uFrom: { value: 1 }, uTo: { value: 1 }, uGain: { value: 1 }, uWave: { value: 1 }, uTime: { value: 0 }, uHome: { value: new T.Vector2(HOME.x, HOME.z) },
    uPointer: { value: new T.Vector3(-9999, 0, 0) }, uFlash: { value: new T.Color(0, 0, 0) }, uSize: { value: new T.Vector2(1, 1) }, uShift: { value: new T.Vector3(0, 0, 1) }, uDim: { value: 1 },
  };

  /* ---- The sky. It is placed on the screen, and moves with the horizon. ---- */
  const place = `uniform vec2 uSize; uniform vec3 uShift; vec4 put(vec2 p){ p=(p-uSize*vec2(.5,.555))*uShift.z+uSize*vec2(.5,.555)+uShift.xy; return vec4(p.x/uSize.x*2.-1.,1.-p.y/uSize.y*2.,.9999,1.); }`;
  const flat = (mesh: T.Mesh, order: number) => { mesh.frustumCulled = false; mesh.renderOrder = order; scene.add(mesh); return mesh; };
  const smoke = { value: Array.from({ length: SHELLS }, () => new T.Vector4(0, 0, 1, 0)) }, smokeColor = { value: Array.from({ length: SHELLS }, () => new T.Color()) };
  flat(new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: { ...shared, uSmoke: smoke, uSmokeColor: smokeColor },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,.9999,1.); }`,
    fragmentShader: `varying vec2 vUv; uniform vec2 uSize; uniform vec3 uShift; uniform float uDim; uniform vec4 uSmoke[${SHELLS}]; uniform vec3 uSmokeColor[${SHELLS}];
     void main(){ vec2 p=vec2(vUv.x,1.-vUv.y)*uSize; p=(p-uShift.xy-uSize*vec2(.5,.555))/uShift.z+uSize*vec2(.5,.555); float y=clamp(p.y/(uSize.y*.6),0.,1.);
      vec3 c=mix(vec3(.0012,.0018,.0033),vec3(.0033,.0056,.0097),smoothstep(0.,.75,y)); c+=vec3(.032,.018,.010)*pow(y,5.)*uDim+vec3(.010,.016,.026)*pow(y,2.5)*(1.-uDim);
      for(int i=0;i<${SHELLS};i++){ float d=distance(p,uSmoke[i].xy)/uSmoke[i].z; c+=uSmokeColor[i]*uSmoke[i].w*exp(-d*d*2.2); }
      gl_FragColor=vec4(c,1.); }`,
  })), -10);

  // Fireworks. Each star draws the path it flew, like a photo with a long exposure.
  const STARS = 300, STEPS = 30;
  const strip = new T.InstancedBufferGeometry(), along: number[] = [], index: number[] = [];
  for (let k = 0; k <= STEPS; k++) { along.push(k / STEPS, -1, 0, k / STEPS, 1, 0); if (k) index.push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k, 2 * k - 1, 2 * k + 1); }
  strip.setAttribute("position", new T.Float32BufferAttribute(along, 3)); strip.setIndex(index);
  const dirs: number[] = [];
  for (let i = 0; i < STARS; i++) { const u = R(-1, 1), a = R(0, 6.283), q = Math.sqrt(1 - u * u); dirs.push(Math.cos(a) * q, u, Math.sin(a) * q, R()); }
  strip.setAttribute("dir", new T.InstancedBufferAttribute(new Float32Array(dirs), 4)); strip.instanceCount = STARS;
  const shells = Array.from({ length: SHELLS }, (_, i) => {
    const uniforms = { ...shared, uAt: { value: new T.Vector3(0, 0, 100) }, uAge: { value: 9 }, uTurn: { value: i }, uA: { value: new T.Color() }, uB: { value: new T.Color() }, uHollow: { value: 0 } };
    const mesh = flat(new T.Mesh(strip, new T.ShaderMaterial({
      uniforms, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide,
      vertexShader: `attribute vec4 dir; uniform vec3 uAt; uniform float uAge,uTurn,uHollow; varying float vA,vF; ${place}
       vec2 at(float t,vec3 d){ float e=1.-exp(-3.2*t); return uAt.xy+d.xy*uAt.z*e+vec2(0.,uAt.z*.24*t*t); }
       void main(){ float c=cos(uTurn),s=sin(uTurn); vec3 d=vec3(dir.x*c-dir.z*s,dir.y,dir.x*s+dir.z*c)*(.93+.12*dir.w);
        float life=.8+.2*dir.w, head=min(life,1.-exp(-uAge*1.25)), tail=max(uHollow*.4,head-mix(.62,.3,uHollow)-.1*dir.w); tail=max(tail,(uAge-1.5)*.55);
        vF=position.x; float t=mix(min(tail,head),head,vF); vec2 p=at(t,d), n=normalize(at(t+.01,d)-p+vec2(1e-4)); float wide=(.55+vF*1.2)*max(.55,uAt.z/250.);
        vA=(.55+.45*d.z)*sin(min(1.,vF*1.15)*1.5708)*(1.-smoothstep(1.3,2.7,uAge+dir.w*.5))*step(tail,head-.004)*mix(.3,1.,smoothstep(0.,.55,uAge)); gl_Position=put(p+vec2(-n.y,n.x)*position.y*wide); }`,
      fragmentShader: `uniform vec3 uA,uB; uniform float uDim; varying float vA,vF; void main(){ gl_FragColor=vec4(mix(uA,uB,smoothstep(.62,.8,vF))*vA*uDim,1.); }`,
    })), -9);
    mesh.visible = false;
    return { mesh, u: uniforms, wait: 0, age: 9 };
  });

  // The clock
  const board = document.createElement("canvas"), pen = board.getContext("2d")!, face = new T.CanvasTexture(board); face.colorSpace = T.SRGBColorSpace; face.minFilter = T.LinearFilter; face.generateMipmaps = false;
  const clockBox = { value: new T.Vector4() };
  flat(new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({
    uniforms: { ...shared, uFace: { value: face }, uBox: clockBox }, transparent: true, depthWrite: false,
    vertexShader: `varying vec2 vUv; uniform vec4 uBox; ${place} void main(){ vUv=uv; gl_Position=put(uBox.xy+vec2(uv.x,1.-uv.y)*uBox.zw); }`,
    fragmentShader: `varying vec2 vUv; uniform sampler2D uFace; uniform float uDim; void main(){ vec4 c=texture2D(uFace,vUv); gl_FragColor=vec4(mix(vec3(.030,.034,.044),vec3(.855,.807,.715),uDim),c.a); }`,
  })), -8);

  /* ---- The buildings ---- */
  const box = new T.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
  const lots: number[][] = [[HOME.x, HOME.z, HOME.w, HOME.h, HOME.d]], B = 40;
  for (let gz = 0; gz < 78; gz++) for (let gx = -46; gx <= 46; gx++) {
    const z = 300 - gz * B - (gz > 26 ? (gz - 26) * 22 : 0), x = gx * B;
    if (Math.abs(x) > 200 + (760 - z) * 0.5 || (z > 120 && R() < 0.1)) continue;
    const mid = Math.exp(-(((x + 150 - gz * 3) / 420) ** 2));
    let h = R(16, 52) + (R() < 0.32 ? R(20, 90) * (0.35 + mid) : 0) + (R() < 0.05 * (0.3 + mid) && z < -300 ? R(60, 150) : 0);
    h = Math.min(h, z > 100 ? R(14, 34) : z > -300 ? R(24, 70) : R(60, 230));
    if (z < -300 && x < 120 && x > -430) h = Math.min(h, R(30, 84));
    if (Math.abs(x - HOME.x) < 38 && Math.abs(z - HOME.z) < 38) continue; // room around Mum's building
    if (Math.abs(x - HOME.x) < 70 && z > HOME.z) h = Math.min(h, R(14, 26));
    const w = R(17, 32), d = R(17, 32);
    lots.push([x + R(-4, 4), z + R(-4, 4), w, h, d]);
    if (h > 70 && R() < 0.7) lots.push([x, z, w * 0.55, h + R(6, 22), d * 0.55]);
  }
  const city = new T.InstancedMesh(box, new T.ShaderMaterial({
    uniforms: shared,
    vertexShader: `attribute vec4 info; varying vec3 vP; flat varying vec3 vN,vS; flat varying vec4 vI; varying float vZ,vY; flat varying float vPower; ${POWER}
     void main(){ vec3 sc=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vS=sc; vP=position*sc; vN=normal; vI=info; vPower=power(instanceMatrix[3].xz,info.w);
      vec4 w=instanceMatrix*vec4(position,1.); vY=w.y; vec4 v=viewMatrix*w; vZ=-v.z; gl_Position=projectionMatrix*v; }`,
    fragmentShader: `varying vec3 vP; flat varying vec3 vN,vS; flat varying vec4 vI; varying float vZ,vY; flat varying float vPower; uniform float uTime,uGain; uniform vec3 uPointer,uFlash; ${NOISE}
     vec3 pick(float r){ return r<.55?vec3(1.,.58,.25): r<.7?vec3(1.,.8,.55): r<.88?vec3(1.,.93,.82): r<.95?vec3(.7,.86,1.):vec3(1.,.45,.25); }
     void main(){ vec3 col=vec3(.0016,.0022,.0036)*(1.+vI.x); float fade=smoothstep(260.,3000.,vZ), on=clamp(vPower,0.,1.);
      float hand=uPointer.z*(1.-smoothstep(.25,1.,distance(gl_FragCoord.xy,uPointer.xy)/(uPointer.z*130.+1.)))*step(.05,vPower);
      if(vN.y>.5){ col=vec3(.0035,.0042,.006)*(.5+h(floor(vP.xz/5.)+vI.xy*40.))*mix(vec3(1.3,1.7,2.3),vec3(1.),on)+uFlash*.030; }
      else { vec2 f=abs(vN.x)>.5?vec2(vP.z,vP.y):vec2(vP.x,vP.y); vec2 cell=vec2(mix(1.7,2.6,vI.y),mix(2.6,3.1,vI.z)); vec2 id=floor(f/cell), q=fract(f/cell); vec2 seed=id+vI.xy*91.+vN.xz*17.;
       float now=floor(uTime/26.+h(seed+5.7)); float floorOn=step(.9,h(vec2(id.y,vI.x*77.)))*step(0.,vI.w);
       float lit=step(1.-(mix(.16,.5,vI.w)+floorOn*.35+hand*.55)*vPower,h(seed+now*.37)); vec2 px=fwidth(f/cell); float soft=clamp(max(px.x,px.y)*1.1,0.,1.);
       float shape=mix(smoothstep(.12,.18,q.x)*smoothstep(.88,.82,q.x)*smoothstep(.2,.27,q.y)*smoothstep(.86,.79,q.y),.45,soft);
       float level=(pow(h(seed+3.3),2.2)*1.5+.12)*(1.+hand*1.1); float gone=smoothstep(vS.y,vS.y-2.5,vP.y);
       float in_=.72+.5*q.y*(1.-soft); vec3 tone=mix(pick(h(seed+9.1)),pick(vI.x),.55);
       float curtain=1.-.45*(1.-soft)*step(.55,h(seed+1.9))*step(.5+.3*h(seed+6.),q.y);
       col+=tone*lit*shape*level*in_*gone*curtain*uGain*min(1.,.4+vPower); col+=vec3(.0045,.0062,.0095)*shape*(1.-lit)*gone*(1.-soft);
       col+=vec3(.02,.013,.008)*(1.-shape)*exp(-vP.y/26.)*on;
       float side=max(0.,dot(vN,normalize(vec3(.7,.1,.6)))); col+=(vec3(.010,.0055,.003)*on+uFlash*.02)*side*smoothstep(0.,120.,vP.y); }
      col+=vec3(1.,.42,.12)*exp(-vY/11.)*.42*on; col=mix(col,mix(vec3(.0075,.0110,.0175),vec3(.021,.0135,.0105),on),fade*.9*exp(-vY/210.)); gl_FragColor=vec4(col,1.); }`,
  }), lots.length);
  const m = new T.Matrix4(), info = new Float32Array(lots.length * 4);
  lots.forEach(([x, z, w, h, d], i) => { m.makeScale(w, h, d).setPosition(x, 0, z); city.setMatrixAt(i, m); info.set([R(), R(), R(), R()], i * 4); });
  info.set([0.2, 0.5, 0.5, -0.36], 0);
  box.setAttribute("info", new T.InstancedBufferAttribute(info, 4)); city.frustumCulled = false; scene.add(city);

  const ground = new T.Mesh(new T.PlaneGeometry(9000, 9000), new T.ShaderMaterial({ uniforms: shared,
    vertexShader: `varying vec2 vAt; void main(){ vec4 w=modelMatrix*vec4(position,1.); vAt=w.xz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec2 vAt; ${POWER} void main(){ gl_FragColor=vec4(mix(vec3(.002,.003,.005),vec3(.022,.011,.006),clamp(power(vAt,.5),0.,1.)),1.); }` }));
  ground.rotation.x = -Math.PI / 2; ground.position.z = -3000; scene.add(ground);

  // Street lamps, cars and the red lamps on tall roofs. Cars keep their lights in a blackout.
  const at: number[] = [], tint: number[] = [], move: number[] = [];
  const lamp = (x: number, y: number, z: number, c: number[], k: number, vx = 0, vz = 0, own = 0) => { at.push(x, y, z); tint.push(c[0] * k, c[1] * k, c[2] * k); move.push(vx, vz, own); };
  for (let i = 0; i < 9000; i++) {
    const gz = Math.floor(R(0, 60)), z = 300 - gz * B - (gz > 26 ? (gz - 26) * 22 : 0) + B / 2, a = R(), b = R(), one = R() < 0.5 ? -1 : 1;
    if (a < 0.6) lamp(R(-1700, 1700), R(1, 5), z + R(-3, 3), [1, 0.55, 0.22], R(0.4, 1.8)); else lamp(R(-1700, 1700), 1.5, z + one * 2, a < 0.8 ? [1, 0.12, 0.06] : [1, 0.9, 0.75], R(0.4, 1.8), one * R(8, 22), 0, 1);
    const x = Math.round(R(-34, 34)) * B + B / 2;
    if (b < 0.5) lamp(x + R(-3, 3), R(1, 4), R(300, -2400), [1, 0.6, 0.25], R(0.4, 1.8)); else lamp(x + (b < 0.78 ? 2.5 : -2.5), 1.5, R(300, -2400), b < 0.78 ? [1, 0.1, 0.05] : [1, 0.93, 0.8], R(0.4, 1.8), 0, (b < 0.78 ? -1 : 1) * R(10, 26), 1);
  }
  for (const [x, z, , h] of lots) if (h > 105 && R() < 0.6) lamp(x, h + 3, z, [1, 0.06, 0.04], 3, 0, 0, 2);
  const lamps = new T.BufferGeometry();
  lamps.setAttribute("position", new T.Float32BufferAttribute(at, 3)); lamps.setAttribute("tint", new T.Float32BufferAttribute(tint, 3)); lamps.setAttribute("move", new T.Float32BufferAttribute(move, 3));
  const lampSize = { value: 2.9 };
  const points = new T.Points(lamps, new T.ShaderMaterial({ uniforms: { ...shared, uDot: lampSize }, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `attribute vec3 tint,move; varying vec3 vC; uniform float uDot; ${POWER}
     void main(){ vec3 p=position; p.x=mod(p.x+move.x*uTime+1700.,3400.)-1700.; p.z=300.-mod(300.-p.z-move.y*uTime,2700.); float on=clamp(power(p.xz,fract(position.x*.37)),0.,1.);
      vC=tint*(move.z>1.5?.55+.45*sin(uTime*2.2+position.x):move.z>.5?mix(.3,1.,on):on); vec4 v=viewMatrix*vec4(p,1.); gl_PointSize=clamp(uDot*projectionMatrix[1][1]*160./-v.z,1.,14.); gl_Position=projectionMatrix*v; }`,
    fragmentShader: `varying vec3 vC; void main(){ gl_FragColor=vec4(vC*smoothstep(.5,.15,length(gl_PointCoord-.5)),1.); }` }));
  points.frustumCulled = false; scene.add(points);

  // Mum's window
  const glow = { value: 0 };
  const pane = (w: number, h: number, body: string, blend = false) => { const p = new T.Mesh(new T.PlaneGeometry(w, h), new T.ShaderMaterial({ uniforms: { uGlow: glow }, transparent: blend, depthWrite: !blend, blending: blend ? T.AdditiveBlending : T.NormalBlending, vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`, fragmentShader: `varying vec2 vUv; uniform float uGlow; void main(){ ${body} }` })); p.position.copy(WINDOW); if (blend) p.position.z += 0.3; scene.add(p); };
  pane(CELL_X * 0.76, CELL_Y * 0.62, `float bar=smoothstep(.02,.035,abs(vUv.x-.5)); vec3 lit=mix(vec3(1.,.5,.18),vec3(1.,.78,.45),vUv.y)*2.3; gl_FragColor=vec4(mix(vec3(.006,.008,.012),lit,uGlow)*mix(.35,1.,bar),1.);`);
  pane(30, 30, `float d=length(vUv-.5)*2.; gl_FragColor=vec4(vec3(1.,.55,.2)*exp(-d*d*9.)*.16*uGlow*(1.-smoothstep(.8,1.,d)),1.);`, true);

  /* ---- Camera, size and time ---- */
  const target = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 }), composer = new EffectComposer(renderer, target);
  const bloom = new UnrealBloomPass(new T.Vector2(4, 4), 0.38, 0.5, 0.86);
  composer.setPixelRatio(1); composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(new OutputPass());

  let W = 0, H = 0, ratio = Math.min(devicePixelRatio, 1.75), text = "", home: HTMLElement | null = null, holder: HTMLElement | null = null;
  let mood: Mood = "ready", since = 0, near = 0, nearFrom = 0, nearTo = 0, nearAt = -99, waveAt = -99, time = 0, last = 0, frame = 0, slow = 0, picked = 0, waiting = 0;
  const mouse = { x: 0, y: 0, tx: 0, ty: 0, on: 0, ton: 0, px: -9999, py: 0 };

  // Letters are placed and measured one by one, because Safari's canvas ignores fontStretch and letterSpacing.
  const type = (size: number) => `800 condensed ${size}px "Archivo Variable"`;
  const steps = (words: string, size: number) => { pen.font = type(size); return [...words].map((c) => pen.measureText(c).width - size * 0.032); };
  const sum = (widths: number[]) => widths.reduce((a, b) => a + b, 0);
  function writeClock() {
    const most = Math.max(sum(steps("00:00", 100)), sum(steps(text, 100))) / 100; // how wide the widest time is, for its height
    const size = Math.min(H * 0.62, (W * 0.94) / most), dpr = ratio, moves = steps(text, size), pad = size * 0.06, wide = sum(moves) + pad * 2;
    board.width = Math.ceil(wide * dpr); board.height = Math.ceil(size * dpr);
    pen.setTransform(dpr, 0, 0, dpr, 0, 0); pen.font = type(size); pen.fillStyle = "#fff";
    let x = pad;
    [...text].forEach((c, i) => { pen.fillText(c, x, size * 0.92); x += moves[i]; });
    face.dispose(); face.needsUpdate = true;
    clockBox.value.set(W * (W > 700 ? 0.022 : 0.02) - pad, H * (W > 700 ? 0.6 : 0.535) - size * 0.92, wide, size);
  }
  function resize() {
    if (!holder) return;
    const w = holder.clientWidth, h = holder.clientHeight;
    if (!w || !h) return;
    W = w; H = h; renderer.setPixelRatio(ratio); renderer.setSize(W, H); composer.setSize(Math.round(W * ratio), Math.round(H * ratio));
    camera.aspect = W / H; shared.uSize.value.set(W, H); lampSize.value = 2.9 * ratio * (H / 900) * 1.05; writeClock();
    if (still) draw();
  }

  const GOLD = ["#ffb45a", "#ffe2b0"], WHITE = ["#ffe0bd", "#ffffff"], RED = ["#ff3b2e", "#ffb199"], GREEN = ["#3fd6a0", "#d8ffe9"];
  function light(x: number, y: number, r: number, [a, b]: string[], age = -0.9) {
    const s = shells.reduce((old, next) => (next.age > old.age ? next : old));
    s.u.uAt.value.set(W * x, H * y, r * Math.min(H, W * 0.9)); s.u.uA.value.set(a); s.u.uB.value.set(b); s.u.uHollow.value = a === RED[0] ? 1 : 0; s.u.uTurn.value = Math.random() * 6; s.age = age;
  }

  const eye = new T.Vector3(), look = new T.Vector3(), spot = new T.Vector3();
  function draw() {
    const go = ease(Math.min(1, Math.max(0, (time - nearAt) / 1.9))); near = nearFrom + (nearTo - nearFrom) * (still ? 1 : go);
    shared.uWave.value = still ? 1 : Math.min(1, Math.max(0, (time - waveAt) / 2.1)); shared.uTime.value = time; shared.uGain.value = 2.9 - near;
    const lit = shared.uFrom.value + (shared.uTo.value - shared.uFrom.value) * shared.uWave.value; shared.uDim.value = Math.min(1, lit * 1.5);

    // Near Mum's window the lens gets longer and turns towards it.
    const slide = 1 - near * 0.7;
    eye.set(mouse.x * 26 * slide, 235 - mouse.y * 10 * slide, 760 - near * 60); look.set(eye.x * 0.4, 196, -900).lerp(spot.set(WINDOW.x - (W > 700 ? 6 : 0), WINDOW.y - 4, WINDOW.z), near);
    camera.position.copy(eye); camera.lookAt(look); camera.fov = 24 * (6 / 24) ** near; camera.setViewOffset(W, H, 0, -H * 0.02 * (1 - near), W, H); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    spot.set(eye.x * 0.4, 196 - 32, -2600).project(camera); // the horizon, which the sky follows
    if (!draw0) draw0 = [spot.x, spot.y];
    shared.uShift.value.set(((spot.x) / 2) * W * (near > 0.001 ? 1 : 0.35), -((spot.y - draw0[1]) / 2) * H, 1 + near * 1.2);

    if (mood === "connected") glow.value = Math.min(1, (time - since) * 5);
    else if (mood === "calling") glow.value = 0.16 + 0.16 * Math.sin((time - since) * 5.2);
    else glow.value = mood === "broken" ? Math.max(0, glow.value - 0.05) : 0;

    const flash = shared.uFlash.value.setRGB(0, 0, 0);
    shells.forEach((s, i) => {
      s.mesh.visible = s.age > 0 && s.age < 2.8; s.u.uAge.value = s.age;
      const k = s.mesh.visible ? Math.min(1, s.age * 7) * Math.exp(-s.age * 1.1) * (s.u.uAt.value.z / 250) * shared.uDim.value : 0;
      smoke.value[i].set(s.u.uAt.value.x, s.u.uAt.value.y, s.u.uAt.value.z, k); smokeColor.value[i].copy(s.u.uA.value).multiplyScalar(0.045); flash.add(spot2.copy(s.u.uA.value).multiplyScalar(k * 0.5));
    });
    shared.uPointer.value.set(mouse.px * ratio, (H - mouse.py) * ratio, mouse.on * ratio);
    composer.render();
    if (home) { spot.copy(WINDOW).project(camera); home.style.transform = `translate(${((spot.x + 1) / 2) * W}px, ${((1 - spot.y) / 2) * H}px)`; home.style.opacity = String(Math.max(0, near * 3 - 2)); }
  }
  let draw0: number[] | null = null; const spot2 = new T.Color();

  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const step = Math.min(0.05, (now - last) / 1000 || 0.016);
    // A slow computer gets fewer pixels, not fewer frames.
    if (last && time > 1.5) { slow = slow * 0.95 + (now - last) * 0.05; if (slow > 30 && ratio > 0.8 && now - picked > 1500) { ratio = Math.max(0.75, ratio * 0.75); picked = now; slow = 16; resize(); } }
    last = now; time += step;
    mouse.x += (mouse.tx - mouse.x) * 0.045; mouse.y += (mouse.ty - mouse.y) * 0.045; mouse.on += (mouse.ton - mouse.on) * 0.08;
    for (const s of shells) s.age += step;
    waiting -= step;
    if (waiting < 0 && mood !== "broken" && near < 0.5) {
      const wild = mood === "connected" && time - since < 9, pick = Math.random();
      light(0.5 + Math.random() * 0.46, 0.1 + Math.random() * 0.26, wild ? 0.2 + Math.random() * 0.14 : 0.13 + Math.random() * 0.17, pick < 0.55 ? GOLD : pick < 0.75 ? WHITE : pick < 0.9 ? RED : GREEN, -Math.random() * 0.4);
      waiting = wild ? 0.45 : 1.7;
    }
    draw();
  }
  const moved = (e: PointerEvent) => {
    if (!holder || e.pointerType === "touch") return;
    const b = holder.getBoundingClientRect(); mouse.px = e.clientX - b.left; mouse.py = e.clientY - b.top; mouse.tx = (mouse.px / W) * 2 - 1; mouse.ty = (mouse.py / H) * 2 - 1; mouse.ton = 1;
  };
  const watch = new ResizeObserver(resize);

  return {
    canvas: renderer.domElement,
    /** Puts the city on the page. It stops drawing when it is taken off again. */
    show(into: HTMLElement, label: HTMLElement | null) {
      holder = into; home = label; into.prepend(renderer.domElement); resize(); watch.observe(into);
      if (time === 0) { light(0.8, 0.22, 0.3, GOLD, 0.9); light(0.955, 0.4, 0.12, RED, 0.7); light(0.6, 0.13, 0.085, GREEN, 0.6); time = 0.01; }
      if (still) draw(); else { last = 0; addEventListener("pointermove", moved, { passive: true }); cancelAnimationFrame(frame); frame = requestAnimationFrame(tick); }
      return () => { if (holder !== into) return; cancelAnimationFrame(frame); removeEventListener("pointermove", moved); watch.disconnect(); holder = home = null; };
    },
    mood(next: Mood) {
      if (next === mood) return;
      const lit = shared.uWave.value > 0.5 ? shared.uTo.value : shared.uFrom.value;
      const was = mood; mood = next; since = time;
      nearFrom = near; nearTo = MOODS[next].near; nearAt = time + (next === "connected" && was === "calling" ? 1.3 : 0); // stay a moment to see the window light up
      const power = next === "calling" ? lit : MOODS[next].power; // a call alone does not bring the lights back
      if (power !== lit) { shared.uFrom.value = lit; shared.uTo.value = power; shared.uWave.value = 0; waveAt = time + (next === "connected" ? (was === "calling" ? 1.5 : 0.7) : next === "broken" ? 0.5 : 0); }
      if (next === "connected") waiting = was === "calling" ? 2.6 : 1.8;
      if (still) { near = nearTo; draw(); }
    },
    clock(next: string) { if (next !== text) { text = next; if (W) { writeClock(); if (still) draw(); } } },
  };
}
export type City = Awaited<ReturnType<typeof buildCity>>;
