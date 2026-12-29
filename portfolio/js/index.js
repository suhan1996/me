// One sketch for the whole menu. The links remain usable without JavaScript.
(() => {
    const stage = document.getElementById('sketch');
    const nav = document.querySelector('nav');
    const tiles = Array.from(nav.querySelectorAll('a'), link => {
        const image = link.querySelector('img');
        return { link, image, label: image.alt, scale: Number(image.style.getPropertyValue('--scale')) || 1 };
    });
    if (!window.p5) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const greeting = Math.random() < .5 ? 'Welcome!' : '欢迎 huān yíng！';
    const mask = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const font = 'bold 192px Arial, sans-serif';

    function sampleText(label) {
        mask.font = font;
        const metrics = mask.measureText(label);
        const width = mask.canvas.width = Math.ceil(metrics.width) + 48;
        const height = mask.canvas.height = 272;
        const baseline = (height + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
        mask.font = font;
        mask.fillText(label, 24, baseline);
        const pixels = mask.getImageData(0, 0, width, height).data;
        const points = [];
        const step = 2 * Math.max(2, Math.round(Math.sqrt(width / 96)));

        for (let y = step / 2; y < height; y += step) {
            for (let x = step / 2; x < width; x += step) {
                if (pixels[(y * width + x) * 4 + 3] < 100) continue;
                const angle = Math.random() * Math.PI * 2;
                const distance = 100 + Math.random() * 360;
                points.push({
                    x, y, dx: Math.cos(angle) * distance, dy: Math.sin(angle) * distance,
                    radius: step * (.28 + Math.random() * .4),
                    color: 'hsl(' + (Math.random() * 360) + ', 72%, 68%)'
                });
            }
        }
        return { width, height, baseline, points };
    }

    new p5(p => {
        let active = null;
        let pointer = null;
        let message = null;
        let labelX, labelY, labelWidth, labelHeight;
        let spacing;
        const waves = [];

        function show(label) {
            message = { label, ...sampleText(label), start: p.millis() };
            p.loop();
        }

        function activate(tile, speak) {
            if (active === tile) return;
            active = tile;
            show(tile.label);
            if (speak && window.speechSynthesis && window.SpeechSynthesisUtterance) {
                const name = tile.label.split(' · ')[0];
                window.speechSynthesis.cancel();
                window.speechSynthesis.speak(new SpeechSynthesisUtterance(name));
            }
        }

        function leave(tile) {
            if (active !== tile) return;
            active = null;
            message = null;
            p.loop();
        }

        function layout() {
            const w = stage.clientWidth;
            const h = stage.clientHeight;
            if (!w || !h) return;
            spacing = p.constrain(Math.min(w, h) / 100, 6, 11);
            waves.length = 0;
            pointer = null;
            // Limit backing-store size on large HiDPI screens.
            const density = Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(9000000 / (w * h)));
            if (p.pixelDensity() !== density) p.pixelDensity(density);
            if (p.width !== w || p.height !== h) p.resizeCanvas(w, h, true);

            for (const tile of tiles) {
                const box = tile.link.getBoundingClientRect();
                tile.x = box.left + box.width / 2;
                tile.y = box.top + box.height / 2;
                tile.size = Math.min(box.width, box.height);
                tile.rim = null;
            }

            // Keep the particles in the gap between rows, clear of the logos.
            const bounds = nav.getBoundingClientRect();
            const rows = [...new Set(tiles.map(tile => Math.round(tile.y)))];
            const middle = Math.floor(rows.length / 2);
            labelX = bounds.left + bounds.width / 2;
            labelWidth = bounds.width * .84;
            if (rows.length === 1) {
                labelY = bounds.top + bounds.height * .89;
                labelHeight = bounds.height * .12;
            } else {
                labelY = (rows[middle - 1] + rows[middle]) / 2;
                labelHeight = (rows[middle] - rows[middle - 1] - tiles[0].size) * .78;
            }
            p.loop();
        }

        function track(event) {
            if (reduced.matches || (event.pointerType === 'touch' && !event.isPrimary)) return;
            const x = event.clientX, y = event.clientY;
            const now = p.millis();
            const press = event.type === 'pointerdown';
            const last = waves[waves.length - 1];
            // Space out the wake by distance so slow movement stays delicate.
            if (press || !pointer || !last || Math.hypot(x - last.x, y - last.y) >= 3 * spacing) {
                waves.push({ x, y, start: now, press, duration: press ? 1350 : 830 });
                if (waves.length > 12) waves.shift();
            }
            pointer = { x, y };
            p.loop();
        }

        function endStroke() {
            pointer = null;
            p.loop();
        }

        p.setup = () => {
            p.createCanvas(1, 1);
            p.noStroke();
            layout();
            const observer = new ResizeObserver(layout);
            observer.observe(stage);
            observer.observe(nav);
            window.addEventListener('resize', layout);
            reduced.addEventListener('change', () => {
                waves.length = 0;
                message = null;
                endStroke();
            });
            nav.addEventListener('pointerdown', track);
            nav.addEventListener('pointermove', track);
            nav.addEventListener('pointerleave', endStroke);
            nav.addEventListener('pointercancel', endStroke);
            nav.addEventListener('pointerup', event => {
                if (event.pointerType === 'touch') endStroke();
            });
            for (const tile of tiles) {
                tile.link.addEventListener('pointerenter', event => {
                    if (event.pointerType !== 'touch') activate(tile, true);
                });
                tile.link.addEventListener('pointerleave', () => leave(tile));
                tile.link.addEventListener('pointerdown', event => {
                    if (event.pointerType === 'touch') activate(tile, false);
                });
                tile.link.addEventListener('pointercancel', () => leave(tile));
                tile.link.addEventListener('focus', () => {
                    if (tile.link.matches(':focus-visible')) activate(tile, false);
                });
                tile.link.addEventListener('blur', () => leave(tile));
            }
            if (!reduced.matches) show(greeting);
        };

        // Displace one shared lattice so overlapping ripples bend the same dots.
        function drawRipples(now) {
            let left = p.width, top = p.height, right = 0, bottom = 0;
            for (let i = waves.length - 1; i >= 0; i--) {
                const wave = waves[i];
                const age = (now - wave.start) / wave.duration;
                if (age >= 1) {
                    waves.splice(i, 1);
                    continue;
                }
                wave.radius = spacing * (2 + (wave.press ? 34 : 15) * age);
                wave.strength = (wave.press ? 1.5 : .85) * (1 - age);
                const reach = wave.radius + 9 * spacing;
                left = Math.min(left, wave.x - reach);
                right = Math.max(right, wave.x + reach);
                top = Math.min(top, wave.y - reach);
                bottom = Math.max(bottom, wave.y + reach);
            }
            const ctx = p.drawingContext;
            const x0 = Math.max(0, Math.floor(left / spacing)) * spacing;
            const y0 = Math.max(0, Math.floor(top / spacing)) * spacing;
            ctx.save();
            ctx.fillStyle = '#d9eaff';
            for (let y = y0; y < Math.min(p.height, bottom); y += spacing) {
                for (let x = x0; x < Math.min(p.width, right); x += spacing) {
                    let lift = 0, light = 0;
                    for (const wave of waves) {
                        const dx = x - wave.x, dy = (y - wave.y) * 1.22;
                        const phase = (Math.sqrt(dx * dx + dy * dy) - wave.radius) / spacing;
                        if (Math.abs(phase) > 9) continue;
                        const amplitude = wave.strength * Math.exp(-phase * phase / 24);
                        const height = amplitude * Math.cos(phase * .85);
                        lift += height;
                        light = Math.max(light, .55 * amplitude + .45 * height);
                    }
                    if (light < .05) continue;
                    ctx.globalAlpha = Math.min(.94, light);
                    ctx.beginPath();
                    ctx.arc(x, y - spacing * 1.35 * Math.tanh(lift),
                        spacing * (.09 + .12 * Math.min(light, 1)), 0, p.TWO_PI);
                    ctx.fill();
                }
            }
            ctx.restore();
        }

        // The dots share one continuous spectrum as they settle into the letterforms.
        function spectrum(ctx, width, height, tilt) {
            const shift = width * tilt * .12;
            const gradient = ctx.createLinearGradient(24 + shift, height * .12,
                width - 24 + shift, height * .88);
            for (const [stop, color] of [
                [0, '#83f5ed'], [.18, '#84bcff'], [.34, '#b6a0ff'], [.5, '#ffafdc'],
                [.63, '#ffdaaf'], [.78, '#acf4e7'], [1, '#85a7ff']
            ]) gradient.addColorStop(stop, color);
            return gradient;
        }

        function drawMessage(now) {
            const { width, height, label, baseline, points, start } = message;
            const age = (now - start) / 1000;
            if (!active && age >= 3.6) {
                message = null;
                return;
            }
            const scale = Math.min(labelWidth / width, labelHeight / 220);
            // Fuse as the particles land, before they start to drift apart again.
            const merge = reduced.matches ? 1 : p.constrain((age - .68) / .2, 0, 1);
            const fade = active ? 1 : Math.min(1, (3.6 - age) * 1.5);
            const tilt = active && pointer ? p.constrain((pointer.x - active.x) / active.size, -.5, .5) : 0;
            const ctx = p.drawingContext;
            ctx.save();
            ctx.translate(labelX - width * scale / 2, labelY - height * scale / 2);
            ctx.scale(scale, scale);
            const color = spectrum(ctx, width, height, tilt);
            if (merge < 1) {
                const scatter = Math.exp(-5 * age) * Math.cos(7 * age) * (1 - merge) ** 2;
                ctx.globalCompositeOperation = merge ? 'source-over' : 'lighter';
                for (const dot of points) {
                    // Close the gaps from left to right, following the light.
                    const t = p.constrain(merge * 2 - dot.x / width, 0, 1);
                    if (t === 1) continue;
                    const radius = Math.max(.45 / scale, dot.radius * (1 + .15 * t));
                    ctx.beginPath();
                    ctx.arc(dot.x + dot.dx * scatter, dot.y + dot.dy * scatter,
                        radius, 0, p.TWO_PI);
                    ctx.fillStyle = dot.color;
                    ctx.globalAlpha = .83 * Math.min(1, age * 4) * (1 - t);
                    ctx.fill();
                    if (t > 0) {
                        ctx.fillStyle = color;
                        ctx.globalAlpha = 4 * t * (1 - t);
                        ctx.fill();
                    }
                }
            }
            if (merge > 0) {
                ctx.globalCompositeOperation = 'source-over';
                ctx.font = font;
                ctx.globalAlpha = fade;
                if (merge < 1) {
                    // Reveal the finished type just behind the particles.
                    const edge = width * merge * 2;
                    ctx.beginPath();
                    ctx.rect(0, 0, Math.max(0, edge - width * .52), height);
                    ctx.clip();
                }
                ctx.fillStyle = color;
                ctx.fillText(label, 24, baseline);
                const sheen = ctx.createLinearGradient(0, 40, 0, height - 40);
                sheen.addColorStop(0, 'rgba(255,255,255,.36)');
                sheen.addColorStop(.42, 'rgba(255,255,255,0)');
                sheen.addColorStop(.82, 'rgba(28,19,104,.17)');
                sheen.addColorStop(1, 'rgba(255,255,255,.22)');
                ctx.fillStyle = sheen;
                ctx.fillText(label, 24, baseline);
                if (!reduced.matches && age < 2.5) {
                    const sweep = p.constrain((age - 1.18) / 1.32, 0, 1);
                    const center = width * (-.25 + 1.5 * sweep);
                    const span = width * .16;
                    const shine = ctx.createLinearGradient(center - span, height / 2 - span * .34,
                        center + span, height / 2 + span * .34);
                    shine.addColorStop(0, 'transparent');
                    shine.addColorStop(.48, 'rgba(255,255,255,.45)');
                    shine.addColorStop(.63, 'rgba(245,255,255,.16)');
                    shine.addColorStop(1, 'transparent');
                    ctx.fillStyle = shine;
                    ctx.fillText(label, 24, baseline);
                }
            }
            ctx.restore();
        }

        // Intersect offset copies, then subtract that interior from the original.
        // An inset edge leaves the fine gaps in each mark open.
        function makeRim(tile, width, height) {
            const radius = p.constrain(tile.size * .012, 1.4, 4);
            const rim = document.createElement('canvas').getContext('2d');
            // Supersample the thin outline so it still curves smoothly after tilting.
            const density = Math.min(2 * p.pixelDensity(), 2048 / Math.max(width, height));
            rim.canvas.width = Math.ceil(width * density);
            rim.canvas.height = Math.ceil(height * density);
            rim.scale(rim.canvas.width / width, rim.canvas.height / height);
            rim.drawImage(tile.image, 0, 0, width, height);
            rim.globalCompositeOperation = 'destination-in';
            for (let i = 0; i < 12; i++) {
                const angle = i * p.TWO_PI / 12;
                rim.drawImage(tile.image, radius * Math.cos(angle),
                    radius * Math.sin(angle), width, height);
            }
            rim.globalCompositeOperation = 'source-out';
            rim.drawImage(tile.image, 0, 0, width, height);
            rim.globalCompositeOperation = 'source-atop';
            return { rim, width, height, radius };
        }

        function drawRim(tile, w, h, dx, dy, now) {
            if (!tile.rim) tile.rim = makeRim(tile, w, h);
            const { rim, width, height, radius } = tile.rim;
            // Light glides in once, then tracks the tilt of the logo.
            const entry = reduced.matches || !message ? 0 : Math.max(0, 1 - (now - message.start) / 950);
            const center = width * (.5 + dx * .72 + dy * .28 - .6 * entry ** 2);
            const light = rim.createLinearGradient(center - width * .56, height * .26,
                center + width * .56, height * .74);
            for (const [position, color] of [
                [0, '#edfdff'], [.18, '#83dafa'], [.34, '#a5acff'], [.47, '#ffe5fa'],
                [.51, '#ffffff'], [.56, '#f5fdff'], [.74, '#92dfff'], [.9, '#b2a6ff'], [1, '#fff2fa']
            ]) light.addColorStop(position, color);
            rim.fillStyle = light;
            rim.fillRect(0, 0, width, height);

            const ctx = p.drawingContext;
            ctx.globalAlpha = 1;
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.shadowColor = 'rgba(148, 195, 255, .75)';
            ctx.shadowBlur = radius * 4 * p.pixelDensity();
            ctx.drawImage(rim.canvas, -width / 2, -height / 2, width, height);
        }

        function drawLogo(tile, now) {
            const { image, size, x, y } = tile;
            const selected = active === tile;
            const scale = size * tile.scale / Math.max(image.naturalWidth, image.naturalHeight);
            const w = image.naturalWidth * scale;
            const h = image.naturalHeight * scale;
            const tilt = selected && !reduced.matches && pointer;
            const dx = tilt ? p.constrain((pointer.x - x) / size, -.5, .5) : 0;
            const dy = tilt ? p.constrain((pointer.y - y) / size, -.5, .5) : 0;
            p.push();
            p.translate(x, y);
            if (selected && !reduced.matches) {
                p.scale(1.035);
                p.applyMatrix(1, dy * .07, dx * .07, 1, dx * size * .06, dy * size * .06);
            }
            p.drawingContext.globalAlpha = selected ? .85 : .5;
            p.drawingContext.drawImage(image, -w / 2, -h / 2, w, h);
            if (selected) drawRim(tile, w, h, dx, dy, now);
            p.pop();
        }

        p.draw = () => {
            const now = p.millis();
            p.background(0);
            if (waves.length) drawRipples(now);
            if (message) drawMessage(now);
            if (tiles.every(tile => tile.image.naturalWidth)) {
                for (const tile of tiles) drawLogo(tile, now);
                stage.classList.add('ready');
            }
            const animatingText = message && !reduced.matches && (!active || now - message.start < 2500);
            if (!animatingText && !waves.length) p.noLoop();
        };
    }, stage);
})();
