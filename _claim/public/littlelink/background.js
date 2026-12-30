import { decodeSketch } from './render.js';
import { createSketch } from './sketch.js';

const motion = matchMedia('(prefers-reduced-motion: reduce)');
function dimensions() {
  const w = Math.max(1, innerWidth);
  const h = Math.max(1, innerHeight);
  const scale = Math.min(1, 1920 / Math.max(w, h), Math.sqrt(1600000 / (w * h)));
  return [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
}

// The profile remains readable even if graphics are unavailable or a frame exceeds its budget.
function run(p) {
  let sketch;
  let failed = false;
  // Scale only coordinates inside this frame to the capped canvas. A quick tap
  // should last long enough to register even between two animation frames.
  const pointer = { x: .5, y: .5, down: false, until: 0 };
  function point(event) {
    if (event.isPrimary === false || motion.matches) return;
    pointer.x = event.clientX / innerWidth;
    pointer.y = event.clientY / innerHeight;
    if (event.type === 'pointerdown' || event.type === 'mousedown') {
      pointer.down = true;
      pointer.until = performance.now() + 140;
    }
  }
  function release() {
    pointer.down = false;
  }
  const input = {
    get mouseX() { return pointer.x * p.width; },
    get mouseY() { return pointer.y * p.height; },
    get mouseIsPressed() { return pointer.down || performance.now() < pointer.until; },
  };
  function stop() {
    failed = true;
    p.noLoop();
    document.querySelector('canvas')?.remove();
    // Only the editor listens to these status flags. Never pass sketch or profile data.
    window.parent.postMessage('nyush:background-error', '*');
  }
  function motionChanged() {
    if (failed || motion.matches || document.hidden) p.noLoop();
    else p.loop();
  }
  p.setup = () => {
    try {
      p.pixelDensity(1);
      p.createCanvas(...dimensions());
      p.frameRate(24);
      for (const type of ['pointerdown', 'pointermove', 'mousedown', 'mousemove']) {
        window.addEventListener(type, point, { passive: true });
      }
      for (const type of ['pointerup', 'pointercancel', 'mouseup', 'blur']) window.addEventListener(type, release);
      document.documentElement.addEventListener('pointerleave', release);
      input.pmouseX = input.mouseX;
      input.pmouseY = input.mouseY;
      sketch = createSketch(decodeSketch(location.hash.slice(1)), p, input);
      sketch.setup();
      if (motion.matches || document.hidden) p.noLoop();
      motion.addEventListener('change', motionChanged);
      document.addEventListener('visibilitychange', motionChanged);
    } catch { stop(); }
  };
  p.draw = () => {
    if (failed) return;
    try {
      sketch.draw();
      input.pmouseX = input.mouseX;
      input.pmouseY = input.mouseY;
      if (p.frameCount === 1) window.parent.postMessage('nyush:background-ready', '*');
    } catch { stop(); }
  };
  p.windowResized = () => {
    if (!failed) p.resizeCanvas(...dimensions());
  };
}

new window.p5(run);
