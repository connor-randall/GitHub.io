// The 3D clock in the hero: the slider turns it.
// clock.bin is made from the printed parts by NotLost-V2/case/web.mjs.
const figure = document.querySelector('.hero figure');
const canvas = figure.querySelector('canvas');
const slider = figure.querySelector('input');

// Values from case/clock.scad: screen lean and height of the glass centre
const S = .5, C = Math.sqrt(3) / 2, TABLE = 49.93 * C + 12.1 * S + 12;
const PAINTS = [[.83, .78, .69], [.012, .012, .012], [.5, .5, .5]]; // plastic, screen and USB port, metal

const VERTEX = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n;
uniform mat4 view, light; uniform vec2 turn; uniform bool shadowPass;
out vec3 at, normal, world; out vec4 lit;
vec3 spin(vec3 v){ return vec3(turn.x*v.x-turn.y*v.y, turn.y*v.x+turn.x*v.y, v.z); }
void main(){
  at = p/100.;
  world = spin(at - vec3(0,22,0));
  normal = spin(n);
  lit = light*vec4(world,1);
  gl_Position = shadowPass ? lit : view*vec4(world,1);
}`;
const FRAGMENT = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 at, normal, world; in vec4 lit; out vec4 color;
uniform sampler2DShadow shadow; uniform sampler2D dial;
uniform vec3 paint, eye; uniform int kind; uniform bool shadowPass;
void main(){
  if(shadowPass) return;
  vec3 n = normalize(normal), sun = normalize(vec3(-.55,-.75,1.15)), look = normalize(eye-world);
  vec3 s = lit.xyz*.5+.5; float sunlight = 0.;
  for(int x=-3;x<=3;x++) for(int y=-3;y<=3;y++) sunlight += texture(shadow, vec3(s.xy+vec2(x,y)*.0022, s.z-.004));
  sunlight /= 49.;
  if(kind==2){ // table: only its shadow is drawn
    float a = (1.-sunlight)*.34*smoothstep(260.,120.,length(world.xy));
    color = vec4(vec3(.2,.13,.07)*a, a); return;
  }
  vec3 base = paint; float shine = .05;
  if(kind==1){
    vec2 d = vec2(at.x, dot(at-vec3(0,0,${TABLE}), vec3(0,${S},${C})));
    float r = length(d), front = step(dot(at-vec3(0,0,${TABLE}), vec3(0,${C},-${S})), .05);
    vec3 art = pow(texture(dial, .5+vec2(d.x,-d.y)/70.7).rgb, vec3(2.2));
    float on = front*(1.-smoothstep(-.1,.1,r-35.));
    if(on>0.) { color = vec4(pow(mix(base,art*.97,on), vec3(1./2.2)), 1); return; } // a lit screen is not shaded
    shine = .06;
  }
  float d = max(dot(n,sun),0.)*sunlight;
  vec3 c = base*(d*vec3(.68,.64,.57) + mix(vec3(.25,.22,.19), vec3(.44,.45,.46), n.z*.5+.5));
  c += shine*sunlight*pow(max(dot(n,normalize(sun+look)),0.),40.);
  color = vec4(pow(c, vec3(1./2.2)), 1);
}`;

const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => a.map(v => v / Math.hypot(...a));
const times = (a, b) => b.map((_, i) => [0, 1, 2, 3].reduce((sum, k) => sum + a[k * 4 + i % 4] * b[(i >> 2) * 4 + k], 0));
const lookAt = (eye, to) => {
  const z = unit(sub(eye, to)), x = unit(cross([0, 0, 1], z)), y = cross(z, x);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
};
const SHADOW = 1024;
const LIGHT = times([1 / 190, 0, 0, 0, 0, 1 / 190, 0, 0, 0, 0, -1 / 300, 0, 0, 0, -1, 1], lookAt([-165, -225, 345], [0, 0, 0]));

function setup(model, art) {
  const gl = canvas.getContext('webgl2', { antialias: true });
  if (!gl) throw new Error('no WebGL 2');
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const u = name => gl.getUniformLocation(program, name);

  const [points, ...counts] = new Uint32Array(model, 0, 4);
  const mesh = (vertices, indices) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.SHORT, false, 12, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.SHORT, true, 12, 6);
    return vao;
  };
  const clock = mesh(new Int16Array(model, 16, points * 6), new Uint16Array(model, 16 + points * 12));
  const far = 30000;
  const table = mesh(new Int16Array([[-far, -far], [far, -far], [far, far], [-far, far]].flatMap(([x, y]) => [x, y, 0, 0, 0, 32767])), new Uint16Array([0, 1, 2, 0, 2, 3]));

  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, art);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const sharper = gl.getExtension('EXT_texture_filter_anisotropic');
  if (sharper) gl.texParameteri(gl.TEXTURE_2D, sharper.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  gl.uniform1i(u('dial'), 1);

  gl.activeTexture(gl.TEXTURE0);
  const depth = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, depth);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.LINEAR);
  for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
  const shadow = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadow);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.uniformMatrix4fv(u('light'), false, LIGHT);
  const [view, turn, shadowPass, paint, eye, kind] = ['view', 'turn', 'shadowPass', 'paint', 'eye', 'kind'].map(u);

  const parts = () => {
    gl.bindVertexArray(clock);
    let start = 0;
    counts.forEach((count, i) => {
      gl.uniform1i(kind, i === 1 ? 1 : 0);
      gl.uniform3fv(paint, PAINTS[i]);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, start);
      start += count * 2;
    });
  };
  return degrees => {
    const angle = (degrees - 30) * Math.PI / 180, { width, height } = canvas;
    gl.uniform2f(turn, Math.cos(angle), Math.sin(angle));

    gl.bindFramebuffer(gl.FRAMEBUFFER, shadow);
    gl.viewport(0, 0, SHADOW, SHADOW);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.uniform1i(shadowPass, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null); // it can't be read while it is being drawn
    parts();

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, depth);
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1i(shadowPass, 0);
    const from = [0, -408, 173], zoom = 4.5, small = Math.min(width, height);
    gl.uniform3fv(eye, from);
    gl.uniformMatrix4fv(view, false, times([zoom * small / width, 0, 0, 0, 0, zoom * small / height, 0, 0, 0, 0, -1.105, -1, 0, 0, -105, 0], lookAt(from, [0, 0, 40])));
    parts();
    gl.bindVertexArray(table);
    gl.uniform1i(kind, 2);
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  };
}

const load = src => new Promise((done, fail) => {
  const image = new Image();
  image.onload = () => done(image);
  image.onerror = fail;
  image.src = src;
});

async function start() {
  const [model, dial, connor] = await Promise.all([
    fetch('clock.bin').then(r => { if (!r.ok) throw new Error(`clock.bin: ${r.status}`); return r.arrayBuffer(); }),
    load('dial-work.webp'), load('connor.webp')]);
  const art = document.createElement('canvas');
  art.width = art.height = 720;
  const pen = art.getContext('2d');
  pen.drawImage(dial, 0, 0, 720, 720);
  pen.drawImage(connor, 411, 318, 120, 40); // the same spot as Work in the "Where am I?" demo

  let draw = setup(model, art), turned = +slider.value, waiting = 0;
  const frame = () => {
    waiting = 0;
    const gap = slider.value - turned;
    turned = Math.abs(gap) < .1 ? +slider.value : turned + gap * .2;
    draw(turned);
    if (turned !== +slider.value) ask();
  };
  const ask = () => { waiting ||= requestAnimationFrame(frame); };
  const say = () => slider.setAttribute('aria-valuetext', `${slider.value} degrees`);
  say();
  slider.addEventListener('input', () => { say(); ask(); });
  new ResizeObserver(() => {
    const sharp = Math.min(devicePixelRatio, 2);
    canvas.width = canvas.clientWidth * sharp;
    canvas.height = canvas.clientHeight * sharp;
    frame(); // now, or the resized canvas would flash empty
  }).observe(canvas);
  canvas.addEventListener('webglcontextlost', event => event.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { draw = setup(model, art); ask(); });
  figure.classList.add('live');
}
start().catch(error => console.error('3D clock:', error)); // the still picture stays
