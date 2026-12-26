// The room: furniture, TV, DVD player, window and lights.
import * as THREE from '../vendor/three.js';
import * as tex from './textures.js';

const { rnd } = tex;
export const SCREEN = { w: .76, h: .57, y: .885, z: -.18 };
export const PLAYER = { y: .205, z: -.08 };

const std = (color, roughness = .6, metalness = 0, extra = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

function box(w, h, d, material, x, y, z, radius = .008) {
    const m = new THREE.Mesh(new THREE.RoundedBoxGeometry(w, h, d, 3, radius), material);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    return m;
}

function roundRect(target, w, h, r, y = 0) {
    const x0 = -w / 2, y0 = y - h / 2;
    target.moveTo(x0 + r, y0);
    target.lineTo(x0 + w - r, y0);
    target.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
    target.lineTo(x0 + w, y0 + h - r);
    target.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
    target.lineTo(x0 + r, y0 + h);
    target.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
    target.lineTo(x0, y0 + r);
    target.quadraticCurveTo(x0, y0, x0 + r, y0);
    return target;
}

function frame(w, h, r, hw, hh, hr, hy, depth, bevel, material) {
    const shape = roundRect(new THREE.Shape(), w, h, r);
    shape.holes.push(roundRect(new THREE.Path(), hw, hh, hr, hy));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 5, curveSegments: 12 });
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = m.receiveShadow = true;
    return m;
}

export async function buildRoom(screen) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#05060d');
    const targets = {};
    const [sony, power] = await Promise.all([
        tex.fromSvg('original/images/sony_tv.svg', 1211, 212, '#3b3e45'),
        tex.fromSvg('original/images/power_bt.svg', 128, 128, '#e8ebf2'),
    ]);

    /* ---- shell ---- */
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 6), std('#fff', 1, 0, { map: tex.carpet() }));
    floor.material.bumpMap = floor.material.map;
    floor.material.bumpScale = 3;
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = 1.8;
    floor.receiveShadow = true;
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), std('#fff', .95, 0, { map: tex.wallpaper() }));
    wall.position.set(0, 2, -.82);
    wall.receiveShadow = true;
    scene.add(floor, wall, box(8, .11, .03, std('#d8d2c2', .5), 0, .055, -.8));

    /* ---- glow-in-the-dark stars ---- */
    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
        const r = i % 2 ? .42 : 1, a = i / 10 * Math.PI * 2 + Math.PI / 2;
        starShape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    const starMat = new THREE.MeshBasicMaterial({ color: '#9dff8a' });
    const stars = new THREE.InstancedMesh(new THREE.ShapeGeometry(starShape), starMat, 46);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), z = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i < 46; i++) {
        const s = rnd(.009, .026);
        m4.compose(new THREE.Vector3(rnd(-.72, 2.3), 1.3 + rnd(1.35) ** 1.3, -.815), q.setFromAxisAngle(z, rnd(6)), new THREE.Vector3(s, s, s));
        stars.setMatrixAt(i, m4);
    }
    scene.add(stars);

    /* ---- cabinet ---- */
    const woodMap = tex.wood();
    const pine = std('#fff', .45, 0, { map: woodMap });
    const hollow = std('#3a1f0e', .9);
    scene.add(
        box(1.62, .045, .62, pine, 0, .4, -.42),
        box(1.56, .05, .58, pine, 0, .045, -.42),
        box(1.56, .4, .02, hollow, 0, .22, -.7),
        box(.045, .34, .58, pine, -.76, .22, -.42),
        box(.045, .34, .58, pine, .76, .22, -.42),
        box(.035, .34, .56, pine, -.4, .22, -.43),
        box(.035, .34, .56, pine, .4, .22, -.43),
        box(.31, .3, .02, pine, -.58, .222, -.15),
        box(.31, .3, .02, pine, .58, .222, -.15),
        box(.75, .02, .54, pine, 0, .135, -.43),
    );
    for (const x of [-.46, .46]) {
        const knob = new THREE.Mesh(new THREE.SphereGeometry(.014, 20, 14), std('#d9b45a', .25, 1));
        knob.position.set(x, .23, -.128);
        scene.add(knob);
    }

    /* ---- TV ---- */
    const tv = new THREE.Group();
    const silver = std('#a9adb6', .38, .35);
    const black = std('#0b0c0f', .35);
    tv.position.set(0, .845, 0);
    const holeY = SCREEN.y - .845;
    const shell = frame(.95, .78, .035, SCREEN.w + .05, SCREEN.h + .05, .035, holeY, .09, .012, silver);
    shell.position.z = -.255;
    const bezel = frame(.9, .7, .02, SCREEN.w, SCREEN.h, .03, holeY, .05, .006, black);
    bezel.position.z = -.235;
    const back = new THREE.Mesh(new THREE.CylinderGeometry(.42, .64, .42, 4, 1), std('#2a2c31', .7));
    back.geometry.rotateY(Math.PI / 4);
    back.geometry.rotateX(-Math.PI / 2);
    back.scale.y = .82;
    back.position.z = -.46;
    back.castShadow = true;

    const glass = new THREE.PlaneGeometry(SCREEN.w + .01, SCREEN.h + .01, 40, 30);
    const p = glass.attributes.position;
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) / SCREEN.w * 2, y = p.getY(i) / SCREEN.h * 2;
        p.setZ(i, .026 * (1 - .5 * (x * x + y * y)));
    }
    glass.computeVertexNormals();
    const crt = new THREE.Mesh(glass, screen.material);
    crt.position.set(0, holeY, SCREEN.z - .015);
    targets.screen = crt;

    const logo = new THREE.Mesh(new THREE.PlaneGeometry(.1, .0175), std('#fff', .4, .3, { map: sony, transparent: true }));
    logo.position.set(0, -.327, -.152);
    const powerBtn = new THREE.Group();
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(.019, .02, .014, 36), std('#4b4f58', .4, .4));
    cap.rotation.x = Math.PI / 2;
    const icon = new THREE.Mesh(new THREE.PlaneGeometry(.02, .02), new THREE.MeshBasicMaterial({ map: power, transparent: true }));
    icon.position.z = .0075;
    const hit = new THREE.Mesh(new THREE.PlaneGeometry(.1, .075), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.z = .01;
    powerBtn.add(cap, icon, hit);
    powerBtn.position.set(.4, -.327, -.148);
    targets.power = powerBtn;
    const led = new THREE.Mesh(new THREE.SphereGeometry(.0045, 12, 8), new THREE.MeshBasicMaterial({ color: '#38ff6a' }));
    led.position.set(.355, -.327, -.152);
    const slots = new THREE.InstancedMesh(new THREE.BoxGeometry(.004, .022, .004), black, 36);
    for (let i = 0; i < 36; i++) slots.setMatrixAt(i, m4.makeTranslation((i < 18 ? -.41 + i * .0095 : .09 + (i - 18) * .0095), -.327, -.153));
    tv.add(shell, bezel, back, crt, logo, powerBtn, led, slots);
    scene.add(tv);

    const note = new THREE.Mesh(new THREE.PlaneGeometry(.17, .17, 1, 6), std('#fff', .9, 0, { map: tex.momsNote(), side: THREE.DoubleSide }));
    const np = note.geometry.attributes.position;
    for (let i = 0; i < np.count; i++) np.setZ(i, (np.getY(i) - .085) ** 2 * .9);
    note.geometry.computeVertexNormals();
    note.position.set(.78, 1.13, -.81);
    note.rotation.z = -.09;
    note.castShadow = true;
    scene.add(note);

    /* ---- DVD player ---- */
    const player = new THREE.Group();
    player.position.set(0, PLAYER.y, PLAYER.z);
    const body = std('#c3c7cf', .32, .55);
    player.add(box(.62, .1, .36, body, 0, 0, -.24, .006));
    const face = box(.6, .078, .01, std('#15171c', .18, .2), 0, 0, -.058, .004);
    player.add(face);
    const tray = new THREE.Group();
    const trayFront = box(.25, .026, .008, body, 0, 0, 0, .003);
    const trayBed = box(.236, .008, .25, std('#2b2e35', .5), 0, -.004, -.128, .003);
    const well = new THREE.Mesh(new THREE.RingGeometry(.02, .109, 64), std('#1a1c21', .5));
    well.rotation.x = -Math.PI / 2;
    well.position.set(0, .0008, -.125);
    trayBed.castShadow = false;
    tray.add(trayFront, trayBed, well);
    tray.position.set(0, .016, -.05);
    player.add(tray);

    const vfdCanvas = Object.assign(document.createElement('canvas'), { width: 256, height: 64 });
    const vfdTex = new THREE.CanvasTexture(vfdCanvas);
    vfdTex.colorSpace = THREE.SRGBColorSpace;
    const vfd = new THREE.Mesh(new THREE.PlaneGeometry(.132, .033), new THREE.MeshBasicMaterial({ map: vfdTex }));
    vfd.position.set(.2, .008, -.0525);
    player.add(vfd);
    let shown;
    const setDisplay = str => {
        if (str === shown) return;
        shown = str;
        const g = vfdCanvas.getContext('2d');
        g.fillStyle = '#15171c';
        g.fillRect(0, 0, 256, 64);
        g.font = '44px "VCR OSD"';
        g.textAlign = 'center';
        g.fillStyle = '#6ff7e8';
        g.fillText(str, 128, 48);
        vfdTex.needsUpdate = true;
    };

    const button = (x, y, r) => {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(r, r, .008, 28), body);
        b.rotation.x = Math.PI / 2;
        b.position.set(x, y, -.05);
        player.add(b);
        return b;
    };
    button(-.27, 0, .012);
    button(-.22, .012, .007);
    button(-.195, .012, .007);
    button(-.17, .012, .007);
    const ejectHit = new THREE.Mesh(new THREE.PlaneGeometry(.62, .1), new THREE.MeshBasicMaterial({ visible: false }));
    ejectHit.position.z = -.045;
    player.add(ejectHit);
    targets.player = ejectHit;
    scene.add(player);

    /* ---- window with rain ---- */
    const paneUniforms = { uTime: { value: 0 }, uDawn: { value: 0 } };
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(.78, 1.05), new THREE.ShaderMaterial({
        uniforms: paneUniforms,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: /* glsl */`
            varying vec2 vUv;
            uniform float uTime, uDawn;
            float h(vec2 p) { p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
            vec3 city(vec2 uv) {
                vec3 night = mix(vec3(.018, .03, .08), vec3(.004, .008, .03), uv.y);
                vec3 dawn = mix(vec3(1., .42, .2), vec3(.2, .36, .66), smoothstep(.1, .85, uv.y));
                vec3 c = mix(night, dawn, uDawn);
                float roof = .22 + .13 * h(vec2(floor(uv.x * 7.), 3.));
                if (uv.y < roof) {
                    c = mix(vec3(.004, .006, .014), vec3(.06, .05, .09), uDawn);
                }
                for (int i = 0; i < 12; i++) {
                    float n = float(i);
                    vec2 at = vec2(h(vec2(n, 1.7)), .04 + .3 * h(vec2(n, 5.1)));
                    float d = length((uv - at) * vec2(.75, 1.));
                    vec3 lamp = mix(vec3(1., .5, .15), vec3(.6, .75, 1.), step(.65, h(vec2(n, 9.))));
                    c += lamp * (smoothstep(.05, .012, d) * .22 + smoothstep(.16, .0, d) * .05) * (1. - uDawn * .85);
                }
                return c;
            }
            void main() {
                float wet = 1. - smoothstep(.55, 1., uDawn);
                vec2 off = vec2(0.);
                for (int i = 0; i < 2; i++) {
                    float n = float(i) + 1.;
                    vec2 grid = vec2(9., 3.) * n;
                    vec2 p = vUv * grid;
                    float col = floor(p.x);
                    p.y += uTime * (.25 + .5 * h(vec2(col, n))) + h(vec2(col, n * 3.)) * 9.;
                    vec2 id = vec2(col, floor(p.y));
                    vec2 f = fract(p) - .5;
                    f.x += (h(id) - .5) * .6;
                    vec2 r = f * vec2(1., grid.x / grid.y * .9);
                    float drop = smoothstep(.13, .05, length(r)) * step(.35, h(id + 7.));
                    float trail = smoothstep(.05, .0, abs(f.x)) * smoothstep(-.02, .45, f.y) * .35 * step(.35, h(id + 7.));
                    off += (r * drop * 1.6 + vec2(f.x * trail * 3., 0.)) * wet;
                }
                gl_FragColor = vec4(city(vUv - off) + length(off) * mix(.12, .4, uDawn), 1.);
            }` }));
    const win = new THREE.Group();
    const paintwork = std('#e4dfd2', .5);
    win.add(pane,
        box(.88, .05, .06, paintwork, 0, .55, .01), box(1, .05, .13, paintwork, 0, -.55, .04),
        box(.05, 1.1, .06, paintwork, -.415, 0, .01), box(.05, 1.1, .06, paintwork, .415, 0, .01),
        box(.028, 1.06, .03, paintwork, 0, 0, .01), box(.8, .028, .03, paintwork, 0, .12, .01));
    win.position.set(-1.28, 1.42, -.8);
    scene.add(win);

    /* ---- bedside crate and lamp ---- */
    const lamp = new THREE.Group();
    const crate = std('#c9c2b4', .7);
    lamp.add(box(.42, .5, .4, crate, 0, .25, 0), box(.36, .19, .01, std('#b8b0a0', .7), 0, .36, .202), box(.36, .19, .01, std('#b8b0a0', .7), 0, .14, .202));
    for (const y of [.14, .36]) {
        const pull = new THREE.Mesh(new THREE.SphereGeometry(.013, 20, 14), std('#d9b45a', .25, 1));
        pull.position.set(0, y, .218);
        lamp.add(pull);
    }
    const base = new THREE.Mesh(new THREE.SphereGeometry(.075, 32, 24), std('#d8553f', .25));
    base.scale.y = 1.15;
    base.position.y = .58;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(.009, .009, .1, 12), std('#d9b45a', .3, 1));
    stem.position.y = .7;
    const shadeMat = std('#e9d9b0', .9, 0, { side: THREE.DoubleSide, emissive: '#ff9a3c', emissiveIntensity: 0 });
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(.085, .15, .17, 48, 1, true), shadeMat);
    shade.position.y = .8;
    base.castShadow = shade.castShadow = true;
    lamp.add(base, stem, shade);
    lamp.position.set(1.17, 0, -.5);
    targets.lamp = lamp;
    scene.add(lamp);

    /* ---- popcorn ---- */
    const bowl = new THREE.Group();
    const profile = [[0, 0], [.06, 0], [.075, .008], [.115, .05], [.135, .1], [.13, .1], [.108, .052], [.07, .016], [0, .012]].map(a => new THREE.Vector2(...a));
    const dish = new THREE.Mesh(new THREE.LatheGeometry(profile, 56), std('#2f6fb5', .3));
    dish.castShadow = dish.receiveShadow = true;
    // Every kernel is a handful of puffs around one point
    const corn = new THREE.InstancedMesh(new THREE.SphereGeometry(.0085, 10, 8), std('#fff', .8), 190 * 5);
    const tint = new THREE.Color(), one = new THREE.Vector3();
    for (let i = 0; i < 190; i++) {
        const a = rnd(6.3), r = Math.sqrt(rnd()) * .118, spilled = i > 183;
        const at = spilled ? new THREE.Vector3(rnd(-.05, .26), .01, rnd(.15, .24)) : new THREE.Vector3(Math.cos(a) * r, .088 + (.115 - r) * .42 + rnd(-.012, .012), Math.sin(a) * r);
        for (let k = 0; k < 5; k++) {
            const puff = at.clone().add(new THREE.Vector3(rnd(-.009, .009), rnd(-.004, .008), rnd(-.009, .009)));
            m4.compose(puff, q.identity(), one.setScalar(rnd(.6, 1.15)));
            corn.setMatrixAt(i * 5 + k, m4);
            corn.setColorAt(i * 5 + k, tint.setHSL(.12, k ? .35 : .75, k ? .88 : .66));
        }
    }
    corn.castShadow = corn.receiveShadow = true;
    bowl.add(dish, corn);
    scene.add(bowl);

    /* ---- light ---- */
    const ambient = new THREE.HemisphereLight('#6f7fae', '#3a2226', .34);
    // Street light falling in through a second window, behind you
    const moon = new THREE.SpotLight('#a9bbff', 44, 9, .36, .15, 1.6);
    moon.position.set(2.3, 2.15, 3.1);
    moon.target.position.set(.02, .82, -.6);
    moon.map = tex.windowLight();
    const lampLight = new THREE.PointLight('#ff9d4a', 0, 5, 1.7);
    lampLight.position.set(1.17, .84, -.46);
    const glowL = new THREE.PointLight('#fff', 1, 5, 1.6);
    const glowR = glowL.clone();
    glowL.position.set(-.26, .9, .16);
    glowR.position.set(.26, .9, .16);
    const beam = new THREE.SpotLight('#fff', 1, 6, 1.15, 1, 1.5);
    beam.position.set(0, .92, -.12);
    beam.target.position.set(0, .1, 1.3);
    for (const l of [beam, moon]) {
        l.castShadow = true;
        l.shadow.mapSize.set(1024, 1024);
        l.shadow.radius = 6;
        l.shadow.bias = -.0006;
        l.shadow.normalBias = .01;
        l.shadow.camera.near = .1;
    }
    crt.castShadow = false;
    scene.add(ambient, moon, moon.target, lampLight, glowL, glowR, beam, beam.target);

    let lampOn = 0, dawn = 0;
    const nightSky = new THREE.Color('#6f7fae'), daySky = new THREE.Color('#ffc9a0');
    const moonCol = new THREE.Color('#a9bbff'), sunCol = new THREE.Color('#ffb27a');

    return {
        scene, targets, player, tray, bowl, led, setDisplay, stars: starMat,
        // How far each light has gone: 0..1
        setLamp(v) {
            lampOn = v;
            shadeMat.emissiveIntensity = v * 1.5;
            lampLight.intensity = v * 3.4;
        },
        setDawn(v) { dawn = v; },
        update(time, dt) {
            paneUniforms.uTime.value = time;
            paneUniforms.uDawn.value += (dawn - paneUniforms.uDawn.value) * (1 - Math.exp(-dt * .7));
            const d = paneUniforms.uDawn.value ** 2;
            ambient.color.lerpColors(nightSky, daySky, d);
            ambient.intensity = .34 + d * 1.5;
            moon.color.lerpColors(moonCol, sunCol, d);
            moon.intensity = 44 + d * 40;
            starMat.color.set('#9dff8a').multiplyScalar(.75 * (1 - d) * (1 - lampOn * .6) + .12);
            // Dark pictures still light a dark room: lift them the way eyes do
            beam.color.copy(screen.left).add(screen.right).multiplyScalar(.5);
            const { r, g, b } = beam.color, lift = Math.max(r, g, b, .002) ** -.45;
            glowL.color.copy(screen.left);
            glowR.color.copy(screen.right);
            glowL.intensity = glowR.intensity = 2.1 * lift;
            beam.intensity = 17 * lift;
        },
    };
}
