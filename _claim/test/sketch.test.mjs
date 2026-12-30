import test from 'node:test';
import assert from 'node:assert/strict';
import { createSketch, validateSketch } from '../public/littlelink/sketch.js';
import { exampleSketch } from '../public/littlelink/example.js';

const draw = body => 'function draw() { ' + body + ' }';

test('Afterglow follows the pointer and pulses on press at phone and laptop sizes', () => {
  for (const [width, height] of [[375, 812], [1280, 720]]) {
    const dots = [];
    const pen = {
      width, height, frameCount: 1, background() {}, fill() {}, noStroke() {},
      min: Math.min, max: Math.max, floor: Math.floor, cos: Math.cos, sin: Math.sin,
      dist: (x, y, a, b) => Math.hypot(x - a, y - b),
      circle: (...args) => dots.push(args),
    };
    function frame(mouseX, mouseIsPressed) {
      const art = createSketch(exampleSketch, pen, { mouseX, mouseY: height / 2, mouseIsPressed });
      dots.length = 0;
      art.setup();
      art.draw();
      assert.equal(dots.length, 448);
      return dots.slice();
    }
    const center = frame(width / 2, false);
    const moved = frame(width / 4, false);
    const pressed = frame(width / 4, true);
    assert.notEqual(center[0][0], moved[0][0]);
    assert.ok(moved.at(-1)[0] < center.at(-1)[0]);
    assert.ok(pressed.at(-1)[2] > moved.at(-1)[2]);
    assert.notEqual(moved[0][1], pressed[0][1]);
  }
});

test('global variables persist in one sketch and drawing commands use the current frame and dimensions', () => {
  const source = `
    let t = 0;
    const count = 3;
    function setup() {
      createCanvas(windowWidth, windowHeight);
      noStroke();
    }
    function draw() {
      background('#fbf8ff');
      fill(100, 85, 255, 80);
      for (let i = 0; i < count; i++) {
        const x = width * i / count;
        circle(x, height / 2 + t, 12 + sin(PI * i));
      }
      t += frameCount * 2;
    }
  `;
  validateSketch(source);
  const calls = [];
  const p = { width: 300, height: 400, frameCount: 1, sin: Math.sin };
  for (const name of ['circle', 'noStroke', 'fill', 'background']) {
    p[name] = (...args) => calls.push([name, ...args]);
  }
  const sketch = createSketch(source, p);
  sketch.setup();
  sketch.draw();
  assert.deepEqual(calls, [
    ['noStroke'], ['background', '#fbf8ff'], ['fill', 100, 85, 255, 80],
    ['circle', 0, 200, 12], ['circle', 100, 200, 12], ['circle', 200, 200, 12],
  ]);
  p.width = 600;
  sketch.draw();
  assert.deepEqual(calls.at(-1), ['circle', 400, 202, 12]);
  const fresh = createSketch(source, p);
  fresh.setup();
  fresh.draw();
  assert.deepEqual(calls.at(-1), ['circle', 400, 200, 12]);
});

test('fixed nested loops, translations and balanced drawing state are supported', () => {
  const source = draw(`
    for (let i = 0; i <= 2; i += 2) {
      push();
      translate(i, 0);
      for (let j = 1; j < 3; j++) point(i, j);
      pop();
    }
  `);
  const calls = [];
  const p = Object.fromEntries(['push', 'translate', 'point', 'pop'].map(name =>
    [name, (...args) => calls.push([name, ...args])]));
  createSketch(source, p).draw();
  assert.deepEqual(calls, [
    ['push'], ['translate', 0, 0], ['point', 0, 1], ['point', 0, 2], ['pop'],
    ['push'], ['translate', 2, 0], ['point', 2, 1], ['point', 2, 2], ['pop'],
  ]);
});

test('rejects unsupported syntax or commands before invoking any p5 methods', () => {
  let visited = false;
  const p = new Proxy({}, { get() { visited = true; } });
  for (const source of [
    'function setup(){}', 'function draw(abc) {}', 'async function draw(){}',
    'function draw(){} function draw(){}', 'function draw(){', 'background(0);' + draw(''),
    ...[
      'alert(0)', 'document.title = 1', 'p.circle(1, 1, 1)', 'console.log(1)',
      'fetch("https://example.com")', 'createImg("x")', 'createCanvas(1,1)',
      'let color=fill(0)', 'fill("url(image)")', 'fill("#ff000")', 'circle(1,2)',
      'fill([])', 'fill(this)', 'fill(...[1,2,3])', 'let a=sin', 'let a = width.xyz',
      'let a = () => {}', 'let a = (1, 2)', 'const x=1; x+=1;', 'toString()',
      'draw()', 'if(false){}', 'while(1){}', 'for(;;){}', 'for(let i=0;i<4;i++) i=0;',
    ].map(body => draw('stroke(0);' + body)),
  ]) {
    assert.throws(() => createSketch(source, p), Error, source);
  }
  assert.equal(visited, false);
});

test('bounds source bytes, nesting, total calls and aggregate loop work at validation', () => {
  const source = draw('background(0)') + '//';
  validateSketch(source.padEnd(4096, ' '));
  for (const input of [null, undefined, {}, [], '', source + '\ud800', source.padEnd(4097, ' '),
    source + '界'.repeat(1400)]) assert.throws(() => validateSketch(input));
  for (const body of [
    'for(let i=0; i<513; i++) point(i,i);',
    'for(let i=0; i<40; i++) for(let j=0; j<40; j++) point(i,j);',
    'for(let i=0; i<5; i+=0) point(i,i);',
    'for(let i=0; i<512; i++) {point(1,1);point(1,1)}',
    'for(let i=0; i<512; i++) {fill(0);stroke(0);point(i,sin(i))}',
    'for(let i=0; i<512; i++) {point(' + 'sin(i)+'.repeat(16) + 'i,1);}',
    'for(let i=0; i<2; i++) background(0);', 'push()', 'pop()',
    'push();'.repeat(9) + 'pop();'.repeat(9),
    'push();for(let i=0;i<2;i++){pop();push();}pop()',
    'point(' + '1+'.repeat(40) + '1,0)', 'point(1e30, 0)',
  ]) assert.throws(() => validateSketch(draw(body)), Error, body);
});

test('outlines cost less than filled shapes and pop restores the fill state', () => {
  const rings = 'for(let i=0; i<100; i++) ellipse(500,500,900+i,900+i);';
  const pen = { push() {}, pop() {}, fill() {}, noFill() {}, ellipse() {} };
  createSketch(draw('noFill();push();fill("#fff");pop();' + rings), pen).draw();
  assert.throws(() => createSketch(draw('push();noFill();pop();' + rings), pen).draw(), /large shapes/);
  assert.throws(() => createSketch(draw('noFill();fill(0);' + rings), pen).draw(), /large shapes/);
});

test('runtime guards reject out-of-range results and excessive overdraw', () => {
  let calls = 0;
  const p = { width: 5000, height: 5000, frameCount: 1, sin: () => NaN,
    circle() { calls++; }, strokeWeight() { calls++; } };
  for (const body of [
    'circle(0, 0, width * height)', 'circle(0, 0, 1 / (frameCount - 1))',
    'circle(0, 0, sin(0))', 'strokeWeight(65)', 'circle(0, 0, width)',
  ]) assert.throws(() => createSketch(draw(body), p).draw());
  assert.equal(calls, 0);
  const lines = 'for(let i=0;i<512;i++) line(0, i, 1920, i);';
  const pen = { push() {}, pop() {}, strokeWeight() {}, line() {} };
  createSketch(draw('push();strokeWeight(64);pop();' + lines), pen).draw();
  assert.throws(() => createSketch(draw('strokeWeight(64);' + lines), pen).draw(), /large shapes/);
});
