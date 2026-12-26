import * as THREE from '../vendor/three.js';
import { DISCS, CLOCK } from './discs.js';
import { Disc, R } from './disc.js';
import { Screen } from './screen.js';
import { Hand } from './hand.js';
import { buildRoom, SCREEN, PLAYER } from './room.js';
import { sfx, unlock, toggleMute, setNight } from './audio.js';
import { tween, wait, stepTweens, ease, clamp, damp, reduced } from './motion.js';

const $ = id => document.getElementById(id);
const canvas = $('stage'), captionEl = $('caption'), actionsEl = $('actions');

const video = document.createElement('video');
video.playsInline = true;
video.preload = 'auto';

/* ------------------------------------------------------------------ state */

const state = {
    mode: 'idle',       // idle | busy | playing | paused | stuck | wiping | dead
    tv: true,
    lamp: false,
    loaded: null,       // disc in the player
    hovered: null,
    stuckAt: 0,         // second at which the current disc gives up
    hits: 0,
    finished: 0,
};

let renderer, composer, bloom, camera, room, screen, discs, rag, dim, hand;

/* ----------------------------------------------------------- captions, UI */

let resting = null;     // caption to return to after hovering something

function say(text, actions = [], { keep = true } = {}) {
    if (keep) resting = { text, actions };
    captionEl.textContent = text;
    const hadFocus = actionsEl.contains(document.activeElement);
    actionsEl.replaceChildren(...actions.map(([label, run]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.addEventListener('click', run);
        return b;
    }));
    if (hadFocus) actionsEl.querySelector('button')?.focus();
}

const whisper = text => { captionEl.textContent = text; };
const restore = () => { if (resting) captionEl.textContent = resting.text; };

function sayIdle() {
    if (state.finished === DISCS.length) {
        say('That was all of them. Five films, and you never got past the opening credits.');
    } else if (state.finished) {
        const left = DISCS.length - state.finished;
        say(`${CLOCK[state.finished]}. ${left} ${left === 1 ? 'disc' : 'discs'} left. Maybe one of them works.`);
    } else {
        say("23:14. It's raining and everyone is asleep. Pick a disc.");
    }
}

/* ----------------------------------------------------------------- camera */

// A shot frames a w x h area around `at`, seen along `from`. Distance follows from the aspect.
const shots = {
    room: { at: [0, .5, 0], from: [0, .36, 1], w: 2.7, h: 1.95 },
    watch: { at: [0, .845, SCREEN.z], from: [0, .035, 1], w: .96, h: .9 },
    hit: { at: [.06, .95, SCREEN.z], from: [.05, .05, 1], w: 1.5, h: 1.36 },
    player: { at: [0, PLAYER.y + .1, 0], from: [.32, .52, 1], w: .8, h: .62 },
};
const view = { pos: new THREE.Vector3(), at: new THREE.Vector3(), pointer: new THREE.Vector2(), sway: new THREE.Vector2(), shake: 0 };
let shot = 'room';

function frameShot(name) {
    const s = shots[name], t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const w = name === 'room' && camera.aspect < 1 ? 1.12 : name === 'hit' && camera.aspect < 1 ? 1.12 : s.w;
    const d = Math.max(s.h / 2 / t, w / 2 / (t * camera.aspect));
    const at = new THREE.Vector3(...s.at);
    return { at, pos: at.clone().addScaledVector(new THREE.Vector3(...s.from).normalize(), d) };
}

function goTo(name, seconds = 1.5) {
    shot = name;
    const from = { pos: view.pos.clone(), at: view.at.clone() }, to = frameShot(name);
    return tween(reduced ? .01 : seconds, t => {
        view.pos.lerpVectors(from.pos, to.pos, t);
        view.at.lerpVectors(from.at, to.at, t);
    });
}

/* ------------------------------------------------------------ disc travel */

const PLACES = {
    wide: [[-.64, .3, .16], [-.32, .37, -.07], [0, .34, .04], [.32, .38, -.1], [.64, .3, .09]],
    tall: [[-.3, .2, .1], [0, .24, -.06], [.3, .2, .05], [-.16, .48, -.08], [.16, .5, .09]],
};

function layOut() {
    const tall = camera.aspect < 1;
    discs.forEach((d, i) => {
        const [x, z, turn] = PLACES[tall ? 'tall' : 'wide'][i];
        d.home.position.set(x, 0, z);
        d.home.rotation = turn;
    });
    room.bowl.position.set(tall ? .44 : -1.05, 0, tall ? .72 : .22);
}

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

// Moves the disc into another parent, along an arc, turning as it goes
function fly(disc, parent, position, rotation, seconds, arc = .12) {
    parent.attach(disc.body);
    const p0 = disc.body.position.clone(), q0 = disc.body.quaternion.clone();
    const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation));
    return tween(seconds, t => {
        disc.body.position.lerpVectors(p0, position, t);
        disc.body.position.y += Math.sin(t * Math.PI) * arc;
        disc.body.quaternion.slerpQuaternions(q0, q1, t);
        disc.body.scale.setScalar(1);
    });
}

const IN_TRAY = v3(0, .004, -.125);
const TRAY_SHUT = -.05, TRAY_OPEN = .185;

function moveTray(open) {
    const from = room.tray.position.z, to = open ? TRAY_OPEN : TRAY_SHUT;
    if (from === to) return Promise.resolve();
    sfx.tray(.75);
    return tween(.8, t => { room.tray.position.z = from + (to - from) * t; });
}

const swingLid = (disc, open) => {
    const from = disc.lid.rotation.z, to = open ? 2 : 0;
    sfx.caseOpen();
    return tween(.45, t => { disc.lid.rotation.z = from + (to - from) * t; });
};

async function putAway(disc) {
    await fly(disc, disc.group, v3(0, .0125, 0), [0, 0, 0], .8, .25);
    await swingLid(disc, false);
}

/* --------------------------------------------------------------- playback */

function setGlitch(v) { screen.uniforms.uGlitch.value = reduced ? v * .5 : v; }

async function play() {
    try {
        await video.play();
        state.mode = 'playing';
        say('', [['Pause', pause], ['Eject', eject]]);
    } catch {
        state.mode = 'paused';
        say('The browser is holding the film back.', [['Play', play], ['Eject', eject]]);
    }
}

function pause() {
    video.pause();
    state.mode = 'paused';
    say('Paused.', [['Play', play], ['Eject', eject]]);
}

async function power(on, quick = false) {
    if (state.tv === on) return;
    state.tv = on;
    room.led.material.color.set(on ? '#38ff6a' : '#ff2a2a');
    sfx[on ? 'tvOn' : 'tvOff']();
    const u = screen.uniforms.uPower, from = u.value;
    if (!on && state.mode === 'playing') pause();
    await tween(on ? .7 : .45, t => { u.value = from + ((on ? 1 : 0) - from) * t; }, on ? ease.out : ease.inOut);
    if (quick || state.mode === 'busy') return;
    if (on && state.mode === 'paused') play();
    else if (!on && state.mode === 'idle') say('Lights out. Mom has no idea.', [['Turn the TV on', () => power(true)]]);
    else if (on && state.mode === 'idle') sayIdle();
}

async function startFilm(disc) {
    screen.show('loading');
    room.setDisplay('LOAD');
    sfx.spinUp();
    goTo('watch', 1.6);
    await wait(1.9);
    setGlitch(0);
    screen.uniforms.uNoise.value = .06;
    screen.show('film');
    state.stuckAt = disc.wiped ? Infinity : disc.info.skipAt;
    await play();
}

async function insert(disc) {
    if (state.mode === 'busy' || state.mode === 'wiping') return;
    if (state.loaded === disc) return;
    if (state.loaded) await eject();
    state.mode = 'busy';
    setHover(null);
    say(disc.info.title);

    // Start and stop inside the click, so the browser lets us play for real in a moment
    video.src = `media/${disc.info.id}.mp4`;
    video.volume = 0;
    video.play().then(() => {
        if (state.mode === 'busy') video.pause();
        video.currentTime = 0;
        video.volume = 1;
    }).catch(() => { video.volume = 1; });

    if (!state.tv) power(true, true);
    screen.show('empty');
    goTo('player', 1.5);
    room.setDisplay('OPEN');
    await Promise.all([swingLid(disc, true), moveTray(true)]);
    await fly(disc, room.tray, IN_TRAY, [0, .3, 0], 1, .16);
    state.loaded = disc;
    await wait(.15);
    await moveTray(false);
    await startFilm(disc);
}

async function eject() {
    const disc = state.loaded;
    if (!disc || state.mode === 'busy' || state.mode === 'wiping') return;
    const finished = state.mode === 'dead' && !disc.done;
    state.mode = 'busy';
    say('');
    video.pause();
    setGlitch(0);
    screen.show('empty');
    room.setDisplay('OPEN');
    goTo('room', 1.7);
    await moveTray(true);
    await putAway(disc);
    state.loaded = null;
    await moveTray(false);
    screen.show('saver');
    state.mode = 'idle';
    if (finished) {
        disc.done = true;
        state.finished++;
        const progress = state.finished / DISCS.length;
        room.setDawn(progress);
        setNight(progress);
    }
    room.setDisplay(CLOCK[state.finished]);
    sayIdle();
}

/* ----------------------------------------------------- skipping and wiping */

const STUCK_LINES = [
    'The disc is skipping.',
    'That helped, for two seconds.',
    'It always works when dad does it.',
    "It's the disc, not the TV.",
];

async function getStuck() {
    state.mode = 'stuck';
    say(STUCK_LINES[Math.min(state.hits, STUCK_LINES.length - 1)], [['Wipe it on your shirt', startWipe], ['Hit the TV', hitTv]]);
    const at = video.currentTime;
    // The player keeps retrying the same quarter second
    for (let i = 0; i < 6 && state.mode === 'stuck'; i++) {
        await wait(.24);
        if (state.mode === 'stuck') video.currentTime = at;
    }
    if (state.mode === 'stuck') video.pause();
}

async function hitTv() {
    if (state.mode !== 'stuck') return;
    const anger = state.hits++;
    state.mode = 'busy';
    video.pause();
    say('');
    goTo('hit', .3);
    const tall = camera.aspect < 1.4;
    await new Promise(fixed => hand.beat(anger, tall, (power, blow, last) => {
        sfx.bang(power, blow === 'fist');
        jolt(power, blow);
        if (last) return fixed();
        // Every blow almost does it: the picture jumps back, then falls apart again
        sfx.crackle();
        tween(.24, t => {
            setGlitch(t < .4 ? .08 : .9);
            screen.uniforms.uRoll.value = reduced ? 0 : (1 - t) * .5 * power;
        }, ease.linear);
    }));
    setGlitch(0);
    tween(.5, t => { screen.uniforms.uRoll.value = reduced ? 0 : 1 - t; }, ease.out);
    state.stuckAt = video.currentTime + 2.2;
    await play();
    setTimeout(() => { if (shot === 'hit') goTo('watch', .9); }, 450);
}

// The TV rocks and squashes like the heavy box it is, and the room feels it
const rock = { angle: 0, speed: 0, squash: 0, squashSpeed: 0, hop: 0, hopSpeed: 0 };
const TV_FOOT = .4;

function jolt(power, blow) {
    if (reduced) return;
    view.shake = 1.5 * power;
    if (blow === 'side') rock.speed += 3 * power;
    else {
        rock.speed += (Math.random() - .5) * 1.2;
        rock.squashSpeed -= 1.7 * power;
    }
    rock.hopSpeed = .55 * power;
    // Bad wiring: the lamp flinches along
    if (!state.lamp) tween(.16, t => room.setLamp(t < 1 && Math.sin(t * 40) > 0 ? .5 * power : 0), ease.linear);
}

function rockTv(dt) {
    // Small steps, so a slow frame can't shake the springs loose
    for (let left = Math.min(dt, .1); left > 0; left -= .008) {
        const step = Math.min(left, .008);
        rock.speed += (-520 * rock.angle - 9 * rock.speed) * step;
        rock.angle += rock.speed * step;
        rock.squashSpeed += (-1500 * rock.squash - 16 * rock.squashSpeed) * step;
        rock.squash += rock.squashSpeed * step;
        rock.hopSpeed -= 9.8 * step;
        rock.hop += rock.hopSpeed * step;
        if (rock.hop < 0) rock.hop = rock.hopSpeed = 0;
    }
    const { tv, bowl } = room;
    tv.rotation.z = rock.angle;
    tv.scale.y = 1 + rock.squash;
    tv.position.x = -Math.sin(rock.angle) * TV_FOOT;
    tv.position.y = .845 + rock.squash * TV_FOOT;
    bowl.position.y = rock.hop;
}

async function startWipe() {
    const disc = state.loaded;
    if (state.mode !== 'stuck') return;
    state.mode = 'busy';
    video.pause();
    say('');
    goTo('player', 1);
    room.setDisplay('OPEN');
    await wait(.5);
    await moveTray(true);
    screen.show('empty');
    setGlitch(0);

    // Hold the disc up to the camera, shiny side first
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const depth = R / (t * Math.min(.62, camera.aspect * .8));
    dim.position.z = -depth - .12;
    dim.visible = true;
    tween(.8, k => { dim.material.opacity = k * .8; });
    await fly(disc, camera, v3(0, depth * t * .12, -depth), [-Math.PI / 2, 0, 0], 1, .03);
    rag.visible = true;
    rag.position.set(R * .9, -R * .4, -depth + .02);
    state.mode = 'wiping';
    state.strip = 0;
    say('Rub the grease off with your shirt.', [['Wipe', wipeStrip]]);
}

async function finishWipe() {
    const disc = state.loaded;
    state.mode = 'busy';
    disc.wiped = true;
    rag.visible = false;
    say('Good as new. Well, almost.');
    await wait(.9);
    tween(.8, k => { dim.material.opacity = (1 - k) * .8; }).then(() => { dim.visible = false; });
    await fly(disc, room.tray, IN_TRAY, [0, .3, 0], 1, .06);
    await moveTray(false);
    await startFilm(disc);
}

function rub(from, to) {
    if (state.mode !== 'wiping') return;
    const clean = state.loaded.wipe(from, to);
    if (from.distanceTo(to) > .02) sfx.wipe();
    if (clean > .93) finishWipe();
}

// One horizontal stroke per press, for anyone not using a pointer
async function wipeStrip() {
    if (state.mode !== 'wiping' || state.strip === null) return;
    const y = .92 - (state.strip % 7) * .14, next = state.strip + 1;
    state.strip = null;
    let last = new THREE.Vector2(.02, y);
    await tween(.3, t => {
        const here = new THREE.Vector2(.02 + .96 * t, y);
        rag.position.set((.5 - here.x) * -2 * R, (here.y - .5) * 2 * R + state.loaded.body.position.y, rag.position.z);
        rub(last, here);
        last = here;
    });
    state.strip = next;
}

function die() {
    state.mode = 'dead';
    video.pause();
    setGlitch(0);
    screen.uniforms.uNoise.value = .3;
    screen.show('dead');
    room.setDisplay('ERR');
    say('', [['Eject', eject]]);
}

function watchFilm() {
    if (state.mode !== 'playing') return;
    const t = video.currentTime;
    const s = Math.floor(t);
    room.setDisplay(`0:${String(s).padStart(2, '0')}`);
    const end = (video.duration || 99) - .25;
    const limit = Math.min(state.stuckAt, end);
    // Warning signs in the last seconds before it goes
    const near = clamp(1 - (limit - t) / (state.hits && state.stuckAt < end ? .7 : 2.6));
    setGlitch(near ** 2 * .9);
    if (t < limit && !video.ended) return;
    if (state.stuckAt < end) getStuck();
    else die();
}

/* ------------------------------------------------------------ interaction */

const ray = new THREE.Raycaster();
let rubbing = null, lastMove = 0;

function toPointer(e) {
    view.pointer.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
    lastMove = performance.now();
}

function pick() {
    ray.setFromCamera(view.pointer, camera);
    const canChoose = state.mode !== 'busy' && shot === 'room';
    const list = [];
    if (canChoose) for (const d of discs) list.push([d.group, { disc: d }]);
    for (const key of ['power', 'lamp', 'player', 'screen']) list.push([room.targets[key], { key }]);
    let best = null;
    for (const [object, what] of list) {
        const hit = ray.intersectObject(object, true)[0];
        if (hit && (!best || hit.distance < best.distance)) best = { distance: hit.distance, ...what };
    }
    return best;
}

function setHover(disc) {
    if (state.hovered === disc) return;
    state.hovered = disc;
    if (disc) whisper(disc.done ? `${disc.info.title}. Still scratched.` : disc.info.title);
    else if (state.mode === 'idle') restore();
}

const discUv = () => {
    ray.setFromCamera(view.pointer, camera);
    // Aim at the disc's plane, so strokes may start and end off the edge
    const p = ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(
        camera.getWorldDirection(v3(0, 0, 0)), state.loaded.body.getWorldPosition(v3(0, 0, 0))), v3(0, 0, 0));
    const local = state.loaded.bottom.worldToLocal(p);
    return new THREE.Vector2(local.x / R / 2 + .5, local.y / R / 2 + .5);
};

function moveRag() {
    const p = view.pointer, depth = -rag.position.z, t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    rag.position.set(p.x * depth * t * camera.aspect, p.y * depth * t, -depth);
}

function onMove(e) {
    toPointer(e);
    if (state.mode === 'wiping') {
        canvas.style.cursor = 'none';
        moveRag();
        const uv = discUv();
        if (rubbing) rub(rubbing, uv);
        if (rubbing) rubbing = uv;
        return;
    }
    if (e.pointerType === 'touch') return;
    const hit = pick();
    setHover(hit?.disc || null);
    const usable = hit && (hit.disc || hit.key === 'power' || hit.key === 'lamp' ||
        ((hit.key === 'player' || hit.key === 'screen') && state.loaded && state.mode !== 'busy'));
    canvas.style.cursor = usable ? 'pointer' : '';
}

function onDown(e) {
    unlock(video);
    toPointer(e);
    if (state.mode === 'wiping') {
        canvas.setPointerCapture(e.pointerId);
        moveRag();
        rubbing = discUv();
        rub(rubbing, rubbing);
        return;
    }
    const hit = pick();
    if (!hit) return;
    if (hit.disc) insert(hit.disc);
    else if (hit.key === 'power') pressPower();
    else if (hit.key === 'lamp') toggleLamp();
    else if (hit.key === 'player') eject();
    else if (hit.key === 'screen') toggleFilm();
}

function toggleFilm() {
    if (state.mode === 'playing') pause();
    else if (state.mode === 'paused' && state.tv) play();
    else if (state.mode === 'stuck') hitTv();
    else if (state.mode === 'dead') eject();
}

function pressPower() {
    if (state.mode === 'busy' || state.mode === 'wiping') return;
    sfx.click();
    power(!state.tv);
}

function toggleLamp() {
    state.lamp = !state.lamp;
    sfx.click();
    const to = state.lamp ? 1 : 0;
    tween(.25, t => room.setLamp(Math.abs(1 - to - t)), ease.out);
}

function mute() {
    $('sound').textContent = toggleMute() ? 'Sound is off' : 'Sound is on';
}

function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key.toLowerCase();
    unlock(video);
    const n = Number(key);
    if (n >= 1 && n <= discs.length) insert(discs[n - 1]);
    else if (key === ' ' && !e.target.closest('button, a')) { e.preventDefault(); toggleFilm(); }
    else if (key === 'e' || key === 'escape') eject();
    else if (key === 'p') pressPower();
    else if (key === 'l') toggleLamp();
    else if (key === 'm') mute();
}

function bindControls() {
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerdown', onDown);
    for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { rubbing = null; });
    canvas.addEventListener('pointerleave', () => { if (!rubbing) setHover(null); });
    addEventListener('keydown', onKey);
    addEventListener('resize', resize);
    actionsEl.addEventListener('pointerdown', () => unlock(video));
    $('sound').addEventListener('click', () => { unlock(video); mute(); });
    video.addEventListener('error', () => {
        if (!video.src || state.mode === 'idle') return;
        const give = () => {
            if (state.mode === 'busy') return void setTimeout(give, 400);
            state.mode = 'paused';
            screen.show('empty');
            say("This disc won't load. Check your connection, then try it again.", [['Eject', eject]]);
        };
        give();
    });

    $('disc-list').append(...discs.map(d => {
        const li = document.createElement('li'), b = document.createElement('button');
        b.type = 'button';
        b.textContent = `Play ${d.info.title}`;
        b.addEventListener('click', () => { unlock(video); insert(d); });
        b.addEventListener('focus', () => { if (state.mode === 'idle') setHover(d); });
        b.addEventListener('blur', () => setHover(null));
        li.append(b);
        return li;
    }));
}

/* ------------------------------------------------------------------- loop */

function resize() {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false);
    composer.setSize(innerWidth, innerHeight);
    layOut();
    Object.assign(view, frameShot(shot));
}

const speed = { sum: 0, n: 0 };
function keepSmooth(dt) {
    speed.sum += dt;
    if (++speed.n < 50) return;
    const ms = speed.sum / speed.n * 1000;
    speed.sum = speed.n = 0;
    const ratio = renderer.getPixelRatio();
    if (ms > 26 && ratio > .8) {
        const next = Math.max(.75, ratio * .78);
        renderer.setPixelRatio(next);
        composer.setPixelRatio(next);
    } else if (ms > 34) bloom.enabled = false;
}

function tick(now) {
    const dt = Math.min(.1, (now - tick.last) / 1000 || .016), time = now / 1000;
    tick.last = now;
    keepSmooth(dt);
    stepTweens(dt);
    watchFilm();
    screen.update(dt, time);
    room.update(time, dt);
    rockTv(dt);

    for (const d of discs) {
        const up = state.hovered === d ? 1 : 0;
        d.lift = damp(d.lift, up, 11, dt);
        d.group.position.copy(d.home.position);
        d.group.position.y += d.lift * .1;
        d.group.position.z += d.lift * .03;
        d.group.rotation.set(d.lift * .75, d.home.rotation * (1 - d.lift), 0, 'YXZ');
    }

    // A slow lean towards the pointer, calmer when the film fills the view
    const reach = reduced ? 0 : shot === 'room' ? .1 : .025;
    view.sway.x = damp(view.sway.x, view.pointer.x * reach, 3, dt);
    view.sway.y = damp(view.sway.y, view.pointer.y * reach * .5, 3, dt);
    view.shake = damp(view.shake, 0, 7, dt);
    const s = view.shake * .022;
    camera.position.copy(view.pos);
    camera.position.x += view.sway.x + Math.sin(time * 71) * s;
    camera.position.y += view.sway.y + Math.sin(time * 93) * s;
    camera.lookAt(view.at);
    if (state.mode === 'wiping') state.loaded.tilt = [view.pointer.x, view.pointer.y];

    const quiet = state.mode === 'playing' && now - lastMove > 3200 && !actionsEl.contains(document.activeElement);
    document.body.classList.toggle('quiet', quiet);
    composer.render(dt);
}

async function main() {
    try {
        renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
    } catch {
        document.body.innerHTML = '<p class="fallback">This room is drawn with WebGL, which is switched off in this browser. The <a href="../">2024 version</a> works without it.</p>';
        return;
    }
    await Promise.all(['40px "VCR OSD"', '40px "Permanent Marker"', '40px "Gochi Hand"'].map(f => document.fonts.load(f)));

    const ratio = Math.min(devicePixelRatio, 2);
    renderer.setPixelRatio(ratio);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.1;

    screen = new Screen(video);
    room = await buildRoom(screen);
    room.setDisplay(CLOCK[0]);
    const pmrem = new THREE.PMREMGenerator(renderer);
    room.scene.environment = pmrem.fromScene(new THREE.RoomEnvironment(), .04).texture;
    room.scene.environmentIntensity = .07;

    camera = new THREE.PerspectiveCamera(32, 1, .02, 30);
    room.scene.add(camera);
    dim = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.MeshBasicMaterial({ color: '#04050c', transparent: true, opacity: 0, depthWrite: false }));
    dim.renderOrder = 5;
    dim.visible = false;
    rag = makeRag();
    camera.add(dim, rag);

    discs = DISCS.map(info => new Disc(info));
    room.scene.add(...discs.map(d => d.group));

    hand = new Hand();
    room.scene.add(hand.group);

    composer = new THREE.EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    composer.setPixelRatio(ratio);
    bloom = new THREE.UnrealBloomPass(new THREE.Vector2(256, 256), .28, .7, .75);
    composer.addPass(new THREE.RenderPass(room.scene, camera));
    composer.addPass(bloom);
    composer.addPass(new THREE.OutputPass());

    resize();
    bindControls();
    screen.onCorner = () => {
        if (state.mode !== 'idle' || !state.tv) return;
        sfx.corner();
        say('IT HIT THE CORNER. Nobody will ever believe you.');
        setTimeout(() => { if (state.mode === 'idle' && state.tv) sayIdle(); }, 6000);
    };
    sayIdle();
    renderer.setAnimationLoop(tick);
    document.body.classList.add('ready');
}

// A corner of striped T-shirt, bunched up around a finger
function makeRag() {
    const geometry = new THREE.SphereGeometry(.034, 40, 28);
    const p = geometry.attributes.position, colours = [];
    const navy = new THREE.Color('#1d2c5e'), white = new THREE.Color('#e9e6df');
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), a = Math.atan2(y, x), r = Math.hypot(x, y) / .034;
        const k = 1 + r * (.07 * Math.sin(a * 3 + 1) + .035 * Math.sin(a * 8) + .02 * Math.sin(a * 17));
        const stripe = Math.sin(y * 330 + x * 90 + Math.sin(x * 140) * .8) > 0 ? navy : white;
        colours.push(stripe.r, stripe.g, stripe.b);
        p.setXYZ(i, x * k, y * k, p.getZ(i) * .4);
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, emissive: '#fff', emissiveIntensity: .02 }));
    mesh.visible = false;
    mesh.renderOrder = 7;
    return mesh;
}

main();
