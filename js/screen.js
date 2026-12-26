// What the TV shows: a 640x480 canvas for menus, or the film, pushed through a CRT shader.
import * as THREE from '../vendor/three.js';
import { reduced } from './motion.js';

const W = 640, H = 480;
const LOGO_COLOURS = ['#3f7bff', '#ff4d6d', '#ffd23f', '#3ddc84', '#ff8a2a', '#c77dff', '#5ce1e6'];

const vertex = /* glsl */`
    varying vec2 vUv;
    varying vec3 vN, vV;
    void main() {
        vUv = uv;
        vec4 p = modelViewMatrix * vec4(position, 1.);
        vN = normalMatrix * normal;
        vV = -p.xyz;
        gl_Position = projectionMatrix * p;
    }`;

const fragment = /* glsl */`
    uniform sampler2D uMap;
    uniform float uTime, uGlitch, uPower, uNoise, uRoll, uGlass;
    varying vec2 vUv;
    varying vec3 vN, vV;

    float hash(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
    }

    // MPEG-style decay: whole macroblocks grab the wrong part of the picture
    vec3 picture(vec2 uv) {
        float tick = floor(uTime * 7.);
        vec2 cell = floor(uv * vec2(40., 30.));
        vec2 slab = floor(uv * vec2(5., 15.));
        float a = hash(cell + tick * 1.7), b = hash(slab + tick * .37);
        float broken = step(1. - uGlitch * .28, a) + step(1. - uGlitch * .5, b);
        vec2 at = uv;
        if (broken > 0.) {
            at = (cell + .5) / vec2(40., 30.);
            at += (vec2(hash(slab + 3.1), hash(slab + 7.7)) - .5) * .35 * uGlitch;
            at = mix(at, uv, .25);
        }
        at.x += (hash(vec2(floor(uv.y * 60.), tick)) - .5) * .03 * uGlitch * step(.8, b);
        at.y = fract(at.y + uRoll);
        float split = .0011 + .006 * uGlitch;
        vec3 c = vec3(
            texture2D(uMap, at + vec2(split, 0.)).r,
            texture2D(uMap, at).g,
            texture2D(uMap, at - vec2(split, 0.)).b);
        if (broken > 1.) c = floor(c.gbr * 4.) / 3.;
        return c;
    }

    void main() {
        vec2 c = vUv - .5;
        // Barrel, then the power-off collapse: picture to line, line to dot
        vec2 uv = c * (1. + .055 * dot(c, c) * 4.);
        float sy = mix(.004, 1., smoothstep(.35, 1., uPower));
        float sx = mix(.002, 1., smoothstep(0., .4, uPower));
        uv = uv / vec2(sx, sy) + .5;

        vec2 edge = smoothstep(vec2(0.), vec2(.006), uv) * smoothstep(vec2(0.), vec2(.006), 1. - uv);
        float inside = edge.x * edge.y * step(.001, uPower);

        vec3 col = picture(clamp(uv, 0., 1.));
        col += (hash(uv * 311. + fract(uTime) * 9.) - .5) * uNoise * (.35 + col);

        // Scanlines and an aperture grille, faded out when too small to resolve
        float px = fwidth(vUv.y) * 240.;
        float fine = 1. - smoothstep(.25, .6, px);
        col *= mix(.86, .72 + .42 * pow(sin(uv.y * 240. * 3.14159), 2.), fine);
        float gx = fract(vUv.x * 320.);
        float fineX = 1. - smoothstep(.2, .5, fwidth(vUv.x) * 320.);
        vec3 grille = vec3(step(gx, .34), step(.33, gx) * step(gx, .67), step(.66, gx));
        col *= mix(vec3(1.), .72 + grille * .75, fineX);

        float vig = 1. - dot(c, c) * .85;
        col *= vig * 1.45 * inside * (1. + (1. - uPower) * 5.);

        // Dark glass with a soft window reflection
        vec3 n = normalize(vN), v = normalize(vV);
        float fres = pow(1. - max(dot(n, v), 0.), 3.);
        float win = smoothstep(.0, .05, c.x + .43 + c.y * .1) * smoothstep(.0, .05, -.24 - c.x - c.y * .1)
                  * smoothstep(.12, .16, c.y) * smoothstep(.45, .4, c.y);
        vec3 glass = vec3(.006, .008, .011) + vec3(.3, .4, .6) * (fres * .25 + win * .035) * uGlass;
        gl_FragColor = vec4(col + glass, 1.);
    }`;

export class Screen {
    constructor(video) {
        this.video = video;
        this.canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
        this.g = this.canvas.getContext('2d');
        this.osd = new THREE.CanvasTexture(this.canvas);
        this.osd.colorSpace = THREE.SRGBColorSpace;
        this.osd.generateMipmaps = false;
        this.osd.minFilter = THREE.LinearFilter;
        this.film = new THREE.VideoTexture(video);
        this.film.colorSpace = THREE.SRGBColorSpace;

        this.uniforms = {
            uMap: { value: this.osd }, uTime: { value: 0 }, uGlitch: { value: 0 },
            uPower: { value: 1 }, uNoise: { value: .06 }, uRoll: { value: 0 }, uGlass: { value: 1 },
        };
        this.material = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms: this.uniforms });

        // An 8x6 thumbnail of the picture tells the room which colour light to throw
        this.probe = Object.assign(document.createElement('canvas'), { width: 8, height: 6 }).getContext('2d', { willReadFrequently: true });
        this.left = new THREE.Color();
        this.right = new THREE.Color();
        this.frame = 0;

        // Speeds are rigged: 7 widths take as long as 6 heights, so the logo leaves a
        // corner and finds one again every ~36 s. We join it 24 s into the first lap.
        this.logo = { x: 0, y: 0, vx: 92, vy: 92 * (396 / 472) * (6 / 7), colour: 0, flash: 0 };
        this.onCorner = () => { };
        for (let i = 0; i < 24 * 60; i++) this.moveLogo(1 / 60);
        this.logo.flash = 0;
        this.mode = 'saver';
    }

    show(mode) {
        this.mode = mode;
        this.uniforms.uMap.value = mode === 'film' ? this.film : this.osd;
    }

    update(dt, time) {
        this.uniforms.uTime.value = time % 100;
        if (this.mode !== 'film' && this.uniforms.uPower.value > 0) {
            this[this.mode](dt, time);
            this.osd.needsUpdate = true;
        }
        if (this.frame++ % 3 === 0) this.sample();
    }

    sample() {
        const source = this.mode === 'film' ? this.video : this.canvas;
        if (this.mode === 'film' && this.video.readyState < 2) return;
        this.probe.drawImage(source, 0, 0, 8, 6);
        const { data } = this.probe.getImageData(0, 0, 8, 6);
        const sum = [0, 0, 0, 0, 0, 0];
        for (let i = 0; i < 48; i++) {
            const side = i % 8 < 4 ? 0 : 3;
            for (let k = 0; k < 3; k++) sum[side + k] += (data[i * 4 + k] / 255) ** 2.2 / 24;
        }
        const p = this.uniforms.uPower.value;
        this.left.setRGB(sum[0] * p, sum[1] * p, sum[2] * p);
        this.right.setRGB(sum[3] * p, sum[4] * p, sum[5] * p);
    }

    blue() {
        const bg = this.g.createLinearGradient(0, 0, W, H);
        bg.addColorStop(0, '#3366ff');
        bg.addColorStop(1, '#000066');
        this.g.fillStyle = bg;
        this.g.fillRect(0, 0, W, H);
    }

    text(str, x, y, size = 30, align = 'left', colour = '#fff') {
        this.g.font = `${size}px "VCR OSD"`;
        this.g.textAlign = align;
        this.g.fillStyle = colour;
        this.g.fillText(str, x, y);
    }

    moveLogo(dt) {
        const l = this.logo;
        let hits = 0;
        for (const [pos, vel, max] of [['x', 'vx', W - 168], ['y', 'vy', H - 84]]) {
            l[pos] += l[vel] * dt;
            if (l[pos] < 0) l[pos] *= -1;
            else if (l[pos] > max) l[pos] = 2 * max - l[pos];
            else continue;
            l[vel] *= -1;
            hits++;
        }
        if (!hits) return;
        l.colour = (l.colour + 1) % LOGO_COLOURS.length;
        const near = (v, max) => Math.min(v, max - v) < 4;
        if (near(l.x, W - 168) && near(l.y, H - 84)) {
            l.flash = 1;
            this.onCorner();
        }
    }

    // Idle: the logo everybody waited for to hit the corner
    saver(dt) {
        const l = this.logo, lw = 168, lh = 84, g = this.g;
        this.moveLogo(dt);
        l.flash = Math.max(0, l.flash - dt * .7);

        const colour = LOGO_COLOURS[l.colour];
        g.fillStyle = '#01020a';
        g.fillRect(0, 0, W, H);
        const glow = g.createRadialGradient(l.x + lw / 2, l.y + lh / 2, 20, l.x + lw / 2, l.y + lh / 2, 420);
        glow.addColorStop(0, colour);
        glow.addColorStop(1, 'transparent');
        g.globalAlpha = .22 + l.flash * .6;
        g.fillStyle = glow;
        g.fillRect(0, 0, W, H);
        g.globalAlpha = 1;

        g.save();
        g.translate(l.x + lw / 2, l.y);
        g.fillStyle = colour;
        g.save();
        g.transform(1, 0, -.16, 1, 0, 0);
        g.font = '900 64px "Arial Black", Arial, sans-serif';
        g.textAlign = 'center';
        g.fillText('OG', 8, 50, 130);
        g.restore();
        g.beginPath();
        g.ellipse(0, 68, 80, 14, 0, 0, 7);
        g.fill();
        g.fillStyle = '#01020a';
        g.font = '900 14px Arial, sans-serif';
        g.textAlign = 'center';
        g.fillText('M O V I E S', 0, 73);
        g.restore();
    }

    loading(dt, time) {
        this.blue();
        this.text('DVD Player', W - 40, H - 40, 26, 'right');
        this.text('Reading disc' + '.'.repeat(1 + Math.floor(time * 3) % 3), 40, 72, 30);
    }

    empty() {
        this.blue();
        this.text('No disc', W / 2, H / 2, 34, 'center');
        this.text('DVD Player', W - 40, H - 40, 26, 'right');
    }

    // The original punchline, word for word
    dead(dt, time) {
        const g = this.g;
        g.fillStyle = '#c9ccd6';
        g.fillRect(0, 0, W, H);
        const k = reduced ? 0 : Math.floor(time * 12);
        for (let i = 0; i < 26; i++) {
            const r = Math.abs(Math.sin(i * 91.7 + k * 3.3));
            g.fillStyle = `rgba(20,24,40,${r * .16})`;
            g.fillRect(0, (i * 53 + k * 17) % H, W, 1 + r * 5);
        }
        this.text('Too many scratches on the DVD', W / 2, 220, 29, 'center', '#0a0c18');
        this.text('Try another one if you', W / 2, 268, 29, 'center', '#0a0c18');
        this.text('are lucky 😉', W / 2, 310, 29, 'center', '#0a0c18');
    }
}
