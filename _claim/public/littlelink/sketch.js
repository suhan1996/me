import { parse } from './parser.js';

// Parse a small drawing language. The source is never run as JavaScript. A
// variable holds a number, and a drawing command cannot return a host object.
const math = new Map(Object.entries({
  sin: 1, cos: 1, tan: 1, atan2: 2, abs: 1, floor: 1, round: 1, ceil: 1, sqrt: 1,
  pow: 2, min: [2, 4], max: [2, 4], noise: [1, 3], random: [0, 2],
  map: 5, lerp: 3, constrain: 3, dist: 4, radians: 1,
}));
const shapes = new Map(Object.entries({
  circle: 3, ellipse: [3, 4], line: 4, point: 2, rect: [4, 5], square: 3, triangle: 6,
}));
const colors = new Set(['background', 'fill', 'stroke']);
const commands = new Map([
  ...shapes, ...Array.from(colors, name => [name, [1, 4]]),
  ['strokeWeight', 1], ['noFill', 0], ['noStroke', 0], ['push', 0], ['pop', 0],
  ['translate', 2], ['rotate', 1], ['createCanvas', 2],
]);
const operators = new Map([
  ['+', (a, b) => a + b], ['-', (a, b) => a - b], ['*', (a, b) => a * b],
  ['/', (a, b) => a / b], ['%', (a, b) => a % b], ['**', (a, b) => a ** b],
]);
const pointerKeys = new Set(['mouseX', 'mouseY', 'pmouseX', 'pmouseY', 'mouseIsPressed']);
const variables = new Set(['width', 'height', 'windowWidth', 'windowHeight', 'frameCount', ...pointerKeys]);
const constants = new Map([['PI', Math.PI], ['TWO_PI', 2 * Math.PI], ['HALF_PI', Math.PI / 2]]);

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function number(value) {
  check(Number.isFinite(value) && Math.abs(value) <= 1e9, 'Use finite numbers within ±1 billion.');
  return value;
}

function build(source, p, pointer = p) {
  check(typeof source === 'string' && source.trim(), 'Add a p5.js sketch with function draw().');
  check(source.length <= 4096 && new TextEncoder().encode(source).length <= 4096, 'Use at most 4096 UTF-8 bytes.');
  check(!/[\uD800-\uDFFF]/u.test(source), 'Use valid Unicode in your sketch.');
  let program;
  try {
    program = parse(source, { ecmaVersion: 2020 });
  } catch (error) {
    throw new Error(error.loc ? 'Check the syntax on line ' + error.loc.line + '.' : 'Simplify your sketch.');
  }

  const names = new Map();
  let weight = 1, operations = 0, loops = 0, calls = 0, calculations = 0, primitives = 0, depth = 0;
  let phase = 'global', painted = false, area = 0;
  const pen = [{ weight: 1, fill: true }];

  function budget(level) {
    operations += weight;
    check(level <= 32 && operations <= 65536, 'Simplify the sketch or reduce its loop counts.');
  }

  function call(node, library, level) {
    const name = node.callee.type === 'Identifier' && node.callee.name;
    check(library.has(name), 'Use only supported p5.js drawing and math functions.');
    const count = library.get(name);
    const [min, max] = Array.isArray(count) ? count : [count, count];
    const args = node.arguments;
    check(args.length >= min && args.length <= max, 'Check the number of arguments to ' + name + '().');
    if (library === math) calculations += weight;
    else calls += weight;
    check(calls <= 1280 && calculations <= 6144, 'Use fewer p5.js calls.');
    if (name === 'createCanvas') {
      check(phase === 'setup' && args.every((arg, i) => arg.type === 'Identifier' &&
        arg.name === ['windowWidth', 'windowHeight'][i]), 'The canvas is sized automatically. Remove createCanvas().');
      return () => {};
    }
    if (name === 'background') {
      check(!painted && weight === 1, 'Use background() only once per frame.');
      painted = true;
    }
    if (name === 'push') check(++depth <= 8, 'Nest at most 8 push() calls.');
    if (name === 'pop') check(--depth >= 0, 'Match pop() with push().');
    const shape = shapes.has(name);
    if (shape) {
      primitives += weight;
      check(primitives <= 512, 'Draw at most 512 shapes per frame.');
    }
    if (colors.has(name) && args.length === 1 && args[0].type === 'Literal' &&
        typeof args[0].value === 'string') {
      const hex = args[0].value;
      check(/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(hex), 'Use hex colors or numeric color channels.');
      return () => {
        if (name === 'fill') pen.at(-1).fill = true;
        p[name](hex);
      };
    }
    const read = args.map(arg => expression(arg, level + 1));
    return () => {
      const values = read.map(get => get());
      if (library === math) return number(p[name](...values));
      check(values.every(n => Math.abs(n) <= 32768), 'Use smaller drawing coordinates.');
      if (name === 'strokeWeight') {
        check(values[0] >= 0 && values[0] <= 64, 'Use stroke weights from 0 to 64.');
        pen.at(-1).weight = Math.max(1, values[0]);
      }
      if (name === 'fill' || name === 'noFill') pen.at(-1).fill = name === 'fill';
      if (name === 'push') pen.push({ ...pen.at(-1) });
      if (name === 'pop') pen.pop();
      // Approximate painted area, including thick strokes on long, thin shapes.
      if (shape) {
        const [x, y, w, h = w, a, b] = values;
        const padding = pen.at(-1).weight;
        if (name === 'line') area += padding * (Math.hypot(w - x, h - y) + padding);
        else if (name === 'point') area += padding * padding;
        else if (name === 'triangle') {
          area += (Math.max(x, w, a) - Math.min(x, w, a) + padding) *
            (Math.max(y, h, b) - Math.min(y, h, b) + padding);
        } else if (!pen.at(-1).fill) {
          area += 2 * padding * (Math.abs(w) + Math.abs(h) + 2 * padding);
        } else area += (Math.abs(w) + padding) * (Math.abs(h) + padding);
        check(area <= 16000000, 'Reduce the size or number of large shapes.');
      }
      p[name](...values);
    };
  }

  function expression(node, level) {
    budget(level);
    if (node.type === 'Literal') {
      const value = number(node.value);
      return () => value;
    }
    if (node.type === 'Identifier') {
      const key = node.name;
      if (constants.has(key)) return () => constants.get(key);
      if (key === 'mouseIsPressed') return () => pointer.mouseIsPressed ? 1 : 0;
      if (pointerKeys.has(key)) return () => number(pointer[key]);
      if (variables.has(key)) return () => number(p[key]);
      const slot = names.get(key);
      check(slot, 'Use only declared numeric variables and supported p5.js values.');
      return () => slot.value;
    }
    if (node.type === 'CallExpression') return call(node, math, level);
    if (node.type === 'UnaryExpression' && ['+', '-'].includes(node.operator)) {
      const get = expression(node.argument, level + 1);
      return node.operator === '+' ? get : () => -get();
    }
    if (node.type === 'BinaryExpression' && operators.has(node.operator)) {
      const apply = operators.get(node.operator);
      const left = expression(node.left, level + 1);
      const right = expression(node.right, level + 1);
      return () => number(apply(left(), right()));
    }
    throw new Error('Use numbers, arithmetic and supported p5.js math calls.');
  }

  function declare(id, mutable, fixed) {
    const key = id.name;
    check(id.type === 'Identifier' && !names.has(key) && !variables.has(key) && !constants.has(key) &&
      !commands.has(key) && !math.has(key) && !['setup', 'draw'].includes(key),
      'Use a new variable name for each let or const.');
    const slot = { mutable, fixed };
    names.set(key, slot);
    return slot;
  }

  // Static counts let validation budget every nested operation before drawing.
  function loop({ init, test, update, body }, level) {
    const decl = init?.kind === 'let' && init.declarations.length === 1 && init.declarations[0];
    const index = decl?.id.name;
    const start = decl?.init?.value;
    const end = test?.right?.type === 'Identifier' ? names.get(test.right.name)?.fixed : test?.right?.value;
    const step = update?.type === 'UpdateExpression' && update.operator === '++' && update.argument.name === index
      ? 1 : update?.operator === '+=' && update.left?.name === index && update.right?.value;
    check(index && test?.left?.name === index && ['<', '<='].includes(test.operator) &&
      [start, end, step].every(Number.isSafeInteger) && step > 0 && step <= 1e9 && end <= 1e9,
      'Use a fixed loop such as for (let i = 0; i < 60; i++).');
    const count = Math.ceil((end - start + (test.operator === '<=' ? 1 : 0)) / step);
    loops += count * weight;
    check(count > 0 && loops <= 512, 'Use 1–512 total loop iterations per frame.');
    const slot = declare(decl.id, false);
    weight *= count;
    const run = block(body.type === 'BlockStatement' ? body.body : [body], level + 1);
    weight /= count;
    names.delete(index);
    return () => {
      for (let i = 0; i < count; i++) {
        slot.value = start + i * step;
        run();
      }
    };
  }

  function statement(node, level) {
    budget(level);
    if (node.type === 'VariableDeclaration' && ['let', 'const'].includes(node.kind)) {
      const initializers = node.declarations.map(({ id, init }) => {
        check(init, 'Initialize each variable with a number.');
        const get = expression(init, level + 1);
        const slot = declare(id, node.kind === 'let', node.kind === 'const' ? init.value : undefined);
        return () => { slot.value = get(); };
      });
      return () => { for (const set of initializers) set(); };
    }
    if (node.type === 'ForStatement') return loop(node, level);
    if (node.type === 'ExpressionStatement') {
      const e = node.expression;
      if (e.type === 'CallExpression') return call(e, commands, level);
      if (e.type === 'AssignmentExpression' && e.left.type === 'Identifier') {
        const slot = names.get(e.left.name);
        const apply = operators.get(e.operator.slice(0, -1));
        check(slot?.mutable && (e.operator === '=' || apply), 'Only change a declared let variable.');
        const get = expression(e.right, level + 1);
        return () => { slot.value = apply ? number(apply(slot.value, get())) : get(); };
      }
    }
    throw new Error('Use let, const, fixed for loops and p5.js drawing commands.');
  }

  function block(nodes, level) {
    const before = new Set(names.keys());
    const stack = depth;
    const steps = [];
    for (const node of nodes) {
      if (node.type === 'EmptyStatement') continue;
      steps.push(statement(node, level));
      check(depth >= stack, 'Match push() and pop() in the same block.');
    }
    check(depth === stack, 'Match push() and pop() in the same block.');
    for (const key of names.keys()) if (!before.has(key)) names.delete(key);
    return () => { for (const run of steps) run(); };
  }

  const globals = [], functions = new Map();
  for (const node of program.body) {
    if (node.type === 'EmptyStatement') continue;
    if (node.type === 'VariableDeclaration') globals.push(statement(node, 0));
    else {
      const id = node.id?.name;
      check(node.type === 'FunctionDeclaration' && !node.async && !node.generator && !node.params.length &&
        ['setup', 'draw'].includes(id) && !functions.has(id), 'Use function draw() and optional function setup().');
      functions.set(id, node.body.body);
    }
  }
  check(functions.has('draw'), 'Add function draw().');
  function callback(name) {
    phase = name;
    painted = false;
    const run = block(functions.get(name) || [], 0);
    return () => {
      area = 0;
      if (name === 'setup') for (const set of globals) set();
      run();
    };
  }
  const setup = callback('setup');
  operations = loops = calls = calculations = primitives = 0;
  return { setup, draw: callback('draw') };
}

export function validateSketch(source) {
  build(source);
}

export function createSketch(source, p, pointer) {
  return build(source, p, pointer);
}
