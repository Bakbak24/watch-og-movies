// One burned disc in its slim plastic case, plus the grime you get to wipe off.
import * as THREE from '../vendor/three.js';
import { discLabel, paint, rnd } from './textures.js';

export const R = .104;
const HOLE = .014;
const CELLS = 14;

const dataSide = {
    vertexShader: /* glsl */`
        varying vec2 vUv; varying vec3 vN, vV;
        void main() {
            vUv = uv;
            vec4 p = modelViewMatrix * vec4(position, 1.);
            vN = normalMatrix * normal; vV = -p.xyz;
            gl_Position = projectionMatrix * p;
        }`,
    fragmentShader: /* glsl */`
        uniform sampler2D uDirt; uniform vec2 uTilt; uniform float uLit;
        varying vec2 vUv; varying vec3 vN, vV;
        vec3 spectrum(float t) {
            return clamp(vec3(1.5) - abs(4. * fract(t) - vec3(1., 2., 3.)), 0., 1.);
        }
        void main() {
            vec2 c = (vUv - .5) * 2.;
            float r = length(c), a = atan(c.y, c.x);
            vec4 dirt = texture2D(uDirt, vUv);
            // Purple dye of a cheap DVD-R; the burned part is a shade darker
            vec3 col = mix(vec3(.16, .13, .3), vec3(.1, .085, .2), smoothstep(.74, .73, r));
            float spokes = 0.; vec3 rainbow = vec3(0.);
            for (int i = 0; i < 3; i++) {
                float at = float(i) * 2.1 + uTilt.x * 1.6 + .5;
                float s = pow(abs(cos((a - at) * .5)), 60.) + pow(abs(cos((a - at) * .5 + 1.57)), 60.);
                rainbow += spectrum(r * 1.5 + uTilt.y * .9 + float(i) * .27 + (a - at) * .08) * s;
                spokes += s;
            }
            float smudge = dirt.a * dirt.b;
            col += rainbow * .75 * (1. - smudge * .85) + spokes * .05;
            col = mix(col, vec3(.3, .27, .24) * (.6 + dirt.g * .6), smudge * .72);
            col += dirt.r * dirt.a * .5;
            float hub = smoothstep(.36, .35, r);
            col = mix(col, vec3(.5, .52, .58), hub * .7);
            col *= .75 + .25 * smoothstep(1., .97, r);
            gl_FragColor = vec4(col * uLit, 1.);
        }`,
};

export class Disc {
    constructor(info) {
        this.info = info;
        this.group = new THREE.Group();      // the case, moves on hover
        this.body = new THREE.Group();       // the disc itself, travels
        this.wiped = false;
        this.done = false;

        const c = new THREE.Color(info.plastic);
        const shell = new THREE.Mesh(new THREE.RoundedBoxGeometry(.25, .01, .225, 3, .004),
            new THREE.MeshStandardMaterial({ color: c, roughness: .22, emissive: c, emissiveIntensity: .05 }));
        shell.position.y = .005;
        shell.castShadow = shell.receiveShadow = true;
        this.lid = new THREE.Group();
        this.lid.position.set(-.125, .018, 0);
        const cover = new THREE.Mesh(new THREE.RoundedBoxGeometry(.25, .005, .225, 2, .002),
            new THREE.MeshStandardMaterial({ color: c.clone().lerp(new THREE.Color('#fff'), .55), roughness: .3, transparent: true, opacity: .16, depthWrite: false }));
        cover.position.x = .125;
        this.lid.add(cover);

        const ring = new THREE.RingGeometry(HOLE, R, 96, 1);
        const top = new THREE.Mesh(ring, new THREE.MeshStandardMaterial({ map: discLabel(info), roughness: .95 }));
        top.rotation.x = -Math.PI / 2;
        top.position.y = .0012;
        this.grime();
        const bottom = new THREE.Mesh(ring, new THREE.ShaderMaterial({
            ...dataSide, uniforms: { uDirt: { value: this.dirt }, uTilt: { value: new THREE.Vector2() }, uLit: { value: 1 } },
        }));
        bottom.rotation.x = Math.PI / 2;
        this.bottom = bottom;
        top.castShadow = true;
        this.body.add(top, bottom);
        this.body.position.y = .0125;

        this.group.add(shell, this.lid, this.body);
        this.home = { position: new THREE.Vector3(), rotation: 0 };
        this.lift = 0;
    }

    // r = scratches, b = greasy fingerprints. Wiping erases only the grease.
    grime() {
        this.dirt = paint(512, 512, g => {
            this.g = g;
            g.globalCompositeOperation = 'lighter';
            for (let i = 0; i < 90; i++) {
                const x = rnd(512), y = rnd(512), r = rnd(40, 130);
                const fill = g.createRadialGradient(x, y, 0, x, y, r);
                const v = Math.floor(rnd(60, 170));
                fill.addColorStop(0, `rgba(0,${v},255,.55)`);
                fill.addColorStop(1, `rgba(0,${v},255,0)`);
                g.fillStyle = fill;
                g.fillRect(x - r, y - r, r * 2, r * 2);
            }
            // Fingerprints
            for (let i = 0; i < 6; i++) {
                const a = rnd(6.3), d = rnd(110, 200);
                g.save();
                g.translate(256 + Math.cos(a) * d, 256 + Math.sin(a) * d);
                g.rotate(rnd(6));
                g.scale(1, 1.4);
                g.strokeStyle = 'rgba(0,120,0,.8)';
                g.lineWidth = 2;
                for (let k = 3; k < 30; k += 4.5) {
                    g.beginPath();
                    g.arc(rnd(2), k * .15, k, 0, 7);
                    g.stroke();
                }
                g.restore();
            }
            g.globalCompositeOperation = 'source-over';
        }, { colour: false });
        this.scratches = Array.from({ length: 34 }, () => {
            const x = rnd(512), y = rnd(512), a = rnd(6.3), l = rnd(30, 190);
            return [x, y, x + Math.cos(a) * l * .5 + rnd(-20, 20), y + Math.sin(a) * l * .5, x + Math.cos(a) * l, y + Math.sin(a) * l, rnd(.15, .8)];
        });
        this.drawScratches();
        this.cells = new Set();
        for (let i = 0; i < CELLS * CELLS; i++) {
            const x = (i % CELLS + .5) / CELLS - .5, y = (Math.floor(i / CELLS) + .5) / CELLS - .5, r = Math.hypot(x, y);
            if (r < .47 && r > .19) this.cells.add(i);
        }
        this.total = this.cells.size;
    }

    drawScratches() {
        const g = this.g;
        g.lineCap = 'round';
        for (const [x0, y0, x1, y1, x2, y2, a] of this.scratches) {
            g.strokeStyle = `rgba(255,0,0,${a})`;
            g.lineWidth = 1 + a * 1.6;
            g.beginPath();
            g.moveTo(x0, y0);
            g.quadraticCurveTo(x1, y1, x2, y2);
            g.stroke();
        }
    }

    // Rub from one uv to another. Returns how clean the disc is, 0..1.
    wipe(from, to) {
        const g = this.g, at = v => [v.x * 512, (1 - v.y) * 512];
        g.save();
        g.globalCompositeOperation = 'destination-out';
        g.lineCap = 'round';
        for (const [width, alpha] of [[120, .25], [88, .6]]) {
            g.strokeStyle = `rgba(0,0,0,${alpha})`;
            g.lineWidth = width;
            g.beginPath();
            g.moveTo(...at(from));
            g.lineTo(...at(to));
            g.stroke();
        }
        g.restore();
        this.drawScratches();
        this.dirt.needsUpdate = true;

        const steps = Math.max(1, Math.ceil(from.distanceTo(to) * 30));
        for (let i = 0; i <= steps; i++) {
            const x = from.x + (to.x - from.x) * i / steps, y = from.y + (to.y - from.y) * i / steps;
            for (const id of this.cells) {
                const cx = (id % CELLS + .5) / CELLS, cy = (Math.floor(id / CELLS) + .5) / CELLS;
                if (Math.hypot(cx - x, cy - y) < .085) this.cells.delete(id);
            }
        }
        return 1 - this.cells.size / this.total;
    }

    set tilt([x, y]) { this.bottom.material.uniforms.uTilt.value.set(x, y); }
}
