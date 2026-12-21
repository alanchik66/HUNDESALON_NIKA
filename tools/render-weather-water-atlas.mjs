// Offline, lossless version of the original drop shader. Run with Node
// from this checkout when changing the material or atlas layout.
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
try {
  const page = await browser.newPage();
  const result = await page.evaluate(async () => {
    const CELL = 32;
    const vertexSource = `
    attribute vec2 point;
    void main() { gl_Position = vec4(point, 0.0, 1.0); }`;

    const waterSource = `
    precision highp float;
    uniform float cell;
    void main() {
      vec2 texel = vec2(gl_FragCoord.x, 10.0 * cell - gl_FragCoord.y) / cell;
      vec2 index = floor(texel);
      if (index.y >= 8.0) {
        // Separate optical exposure from the water body so wind and speed can
        // change the direction and length continuously without stretching water.
        float t = clamp((texel.y - 8.125) / 1.75, 0.0, 1.0);
        float x = abs(texel.x * 2.0 - 1.0) / (.07 + .72 * t);
        float core = exp(-x * x * 3.2);
        float energy = t * (.37 + .46 * t) * (.90 + .10 * cos(13.0 * t));
        gl_FragColor = vec4(mix(vec3(.69,.81,.91), vec3(.96,.99,1.), core),
            energy * (.58 * core + .42 * (1.0 - smoothstep(.16, 1.0, x))));
        return;
      }
      float flattening = index.y * .05;
      float lean = (mod(index.x, 5.0) - 2.0) * .25;
      float light = floor(index.x / 5.0) * .5;
      vec2 p = (fract(texel) - .5) / .375;
      p.x -= lean * .11 * p.y;
      // A small drop is nearly spherical. With increasing mass the underside
      // broadens and flattens, while the crown remains a curved cap.
      float h = 1.0 - flattening * mix(.2, 1.0, smoothstep(-.05, .32, p.y));
      vec2 q = p / vec2(1.0 + flattening * .14 * p.y, h);
      float mask = 1.0 - smoothstep(.94, 1.06, length(q));
      vec3 n = normalize(vec3(q.x, q.y/h, sqrt(max(.0001, 1.0-dot(q,q)))));
      vec3 eye = vec3(0.,0.,-1.);
      vec3 reflection = reflect(eye,n);
      vec3 ray = refract(eye,n,1.0/1.333);
      vec3 exitNormal = normalize(n - 2.0 * dot(n,ray) * ray);
      vec3 transmitted = refract(ray,-exitNormal,1.333);
      // A virtual sky and horizon, not a capture of the user's surroundings.
      float sky = smoothstep(-.33,.36,-transmitted.y + .10 * lean);
      float fresnel = .0204 + .9796 * pow(max(0.,1.0 - n.z),5.0);
      vec3 key = normalize(vec3(-.44 + lean*.45,-.66,.56));
      float glint = pow(max(0., dot(reflection,key)),10.0);
      float focus = exp(-45.0 * pow(abs(q.y - .38 + .23*q.x*q.x + .14*lean),2.0));
      float bounce = smoothstep(-.42,.45,-reflection.y);
      vec3 glass = mix(vec3(.30,.46,.59),vec3(.83,.94,1.),sky);
      vec3 color = mix(glass,vec3(.32,.44,.53) + .64*bounce,fresnel);
      color += (.39 + .27*light) * glint + .18*focus;
      float alpha = mask * (.32 + .31*sky + .23*focus + .65*glint + .09*light);
      gl_FragColor = vec4(min(vec3(1.),color),min(1.,alpha));
    }`;

    function bakeWater(view, document, target, width, height) {
      if (!view?.WebGLRenderingContext) return false;
      let gl;
      try {
        const surface = view.OffscreenCanvas ? new view.OffscreenCanvas(width, height) : document.createElement('canvas');
        surface.width = width;
        surface.height = height;
        gl = surface.getContext('webgl', {
          alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: false,
          powerPreference: 'low-power', failIfMajorPerformanceCaveat: true,
        });
        if (!gl) return false;
        const program = gl.createProgram();
        for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, waterSource]]) {
          const shader = gl.createShader(type);
          gl.shaderSource(shader, source);
          gl.compileShader(shader);
          gl.attachShader(program, shader);
          gl.deleteShader(shader);
        }
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
        gl.useProgram(program);
        gl.uniform1f(gl.getUniformLocation(program, 'cell'), CELL);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        const point = gl.getAttribLocation(program, 'point');
        gl.enableVertexAttribArray(point);
        gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) return false;
        target.drawImage(surface, 0, 0);
        return target.getImageData(CELL / 2, CELL / 2, 1, 1).data[3] > 0;
      } catch {
        return false;
      } finally {
        gl?.getExtension?.('WEBGL_lose_context')?.loseContext();
      }
    }
    const canvas = document.createElement('canvas');
    const width = 15 * CELL, height = 10 * CELL;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!bakeWater(window, document, ctx, width, height)) throw new Error('No WebGL water shader');
    const initial = ctx.getImageData(0, 0, width, height).data;
    const png = canvas.toDataURL('image/png');
    const blob = await (await fetch(png)).blob();
    const image = await globalThis.createImageBitmap(blob);
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0);
    image.close();
    const restored = ctx.getImageData(0, 0, width, height).data;
    let difference = 0;
    for (let i = 0; i < restored.length; i++) if (initial[i] !== restored[i]) difference++;
    return { data: png.split(',')[1], difference, width, height };
  });
  const { data, difference, width, height } = result;
  console.log({ width, height, difference });
  if (difference) throw new Error('Lossy water texture');
  await writeFile(new URL('../assets/images/weather/rain-optics-v1.png', import.meta.url), Buffer.from(data, 'base64'));
} finally {
  await browser.close();
}
