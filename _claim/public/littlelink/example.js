export const exampleSketch = `// theme: dark
// Afterglow — move through the waves and tap to send a pulse.
let cx = width / 2, cy = height / 2;
let pulse = 0;
function setup() { background(4, 5, 10); }
function draw() {
  background(4, 5, 10, 135);
  noStroke();
  const t = frameCount * 0.013;
  const s = min(width, height);
  cx += (mouseX - cx) * 0.16;
  cy += (mouseY - cy) * 0.16;
  pulse = max(mouseIsPressed, pulse * 0.94);
  for (let j = 0; j < 6; j++) {
    const side = 1 - 2 * (j % 2);
    const layer = floor(j / 2);
    const bend = 0.095 + 0.026 * layer;
    for (let i = 0; i < 64; i++) {
      const u = (i + j * 0.38) / 64;
      const a = 7 * u + side * t + layer * 0.44;
      const x = width * u;
      const y = height * (0.5 + side * (0.32 + bend * sin(a) + 0.045 * cos(2 * a + t)));
      const d = dist(x, y, cx, cy) / s;
      const pull = 1 / (1 + 32 * d * d);
      const ripple = pulse * cos(27 * d + pulse * 14);
      const h = u * 6 + j * 0.6 + 0.4 * t;
      const size = s * (0.0035 + 0.004 * (1 + cos(a * 1.8)) + 0.008 * pull);
      fill(190 + 64 * cos(h), 195 + 50 * cos(h + 2), 220 + 35 * cos(h + 4), 225 - 42 * layer);
      circle(x + (cx - x) * pull * 0.75, y + (cy - y) * pull * 1.6 + s * 0.09 * ripple, size);
    }
  }
  for (let k = 0; k < 64; k++) {
    const angle = k * 2.4 + 0.6 * t;
    const radius = s * (0.01 + k / 600 + 0.30 * pulse);
    fill(185 + 65 * cos(angle), 192 + 55 * sin(angle), 255, 150 + 100 * pulse);
    circle(cx + radius * cos(angle), cy + radius * sin(angle), s * (0.005 + 0.007 * pulse));
  }
}`;
