// Every sound in the room is synthesised here. The only recorded audio is the films.
let ctx, master, noise, rainGain, birdsTimer;
let muted = false;

export const isMuted = () => muted;

export function unlock(video) {
    if (ctx) {
        if (ctx.state === 'suspended') ctx.resume();
        return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    ctx = new Ctx();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(ctx.destination);

    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // Rain on glass: a dull roar plus a bit of hiss
    rainGain = ctx.createGain();
    rainGain.gain.value = 0;
    rainGain.gain.linearRampToValueAtTime(.05, ctx.currentTime + 3);
    rainGain.connect(master);
    for (const [type, freq, level] of [['lowpass', 420, 1], ['highpass', 5200, .12]]) {
        const src = loopNoise(), filter = biquad(type, freq), g = ctx.createGain();
        g.gain.value = level;
        src.connect(filter).connect(g).connect(rainGain);
        src.start();
    }

    // Film sound goes through two small TV speakers
    const film = ctx.createMediaElementSource(video);
    const hi = biquad('highpass', 140), lo = biquad('lowpass', 7200), box = biquad('peaking', 900);
    box.gain.value = 4;
    film.connect(hi).connect(box).connect(lo).connect(master);
}

export function toggleMute() {
    muted = !muted;
    if (ctx) master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, .05);
    return muted;
}

function biquad(type, freq, q = .7) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
}

function loopNoise() {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    return src;
}

function burst({ type = 'bandpass', freq = 1000, to = freq, q = 1, level = .2, length = .1, delay = 0 }) {
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const src = loopNoise(), f = biquad(type, freq, q), g = ctx.createGain();
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(to, t + length);
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(.0001, t + length);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random());
    src.stop(t + length);
}

function tone({ type = 'sine', freq, to = freq, level = .1, length = .2, delay = 0, attack = .005 }) {
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(to, t + length);
    g.gain.setValueAtTime(.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(.0001, t + length);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + length + .02);
}

export const sfx = {
    click() {
        burst({ freq: 2600, level: .25, length: .03 });
        tone({ freq: 190, to: 90, level: .12, length: .06 });
    },
    caseOpen() {
        burst({ freq: 3400, level: .3, length: .025 });
        burst({ freq: 1700, level: .2, length: .05, delay: .07 });
    },
    tray(seconds = .8) {
        tone({ type: 'sawtooth', freq: 88, to: 104, level: .035, length: seconds, attack: .05 });
        burst({ freq: 900, to: 1300, q: 3, level: .05, length: seconds });
        burst({ type: 'lowpass', freq: 300, level: .4, length: .09, delay: seconds - .04 });
    },
    spinUp() {
        tone({ freq: 110, to: 760, level: .025, length: 1.7, attack: .5 });
        burst({ freq: 500, to: 2400, q: 5, level: .05, length: 1.7 });
        for (const d of [.7, .84, 1.2]) burst({ freq: 1900, q: 6, level: .12, length: .04, delay: d });
    },
    tvOn() {
        tone({ freq: 58, to: 46, level: .35, length: .5 });
        burst({ type: 'highpass', freq: 5000, level: .05, length: .5 });
    },
    tvOff() {
        tone({ freq: 900, to: 60, level: .1, length: .25 });
        burst({ type: 'highpass', freq: 4000, level: .08, length: .35 });
    },
    // A hand on a hollow plastic box with a loose picture tube in it. Most of the energy
    // sits between 200 Hz and 4 kHz, because laptop and phone speakers play nothing lower.
    bang(power = 1, fist = false) {
        if (!ctx) return;
        const t = ctx.currentTime, bus = ctx.createGain(), drive = ctx.createWaveShaper(), level = ctx.createGain();
        drive.curve = Float32Array.from({ length: 513 }, (_, i) => Math.tanh((i / 256 - 1) * 2.6));
        level.gain.value = Math.min(1, .72 * power);
        bus.connect(drive).connect(level).connect(master);

        const crack = (type, freq, q, gain, length, delay = 0) => {
            const s = loopNoise(), f = biquad(type, freq, q), g = ctx.createGain();
            g.gain.setValueAtTime(0, t + delay);
            g.gain.linearRampToValueAtTime(gain, t + delay + .0015);
            g.gain.exponentialRampToValueAtTime(.0005, t + delay + length);
            s.connect(f).connect(g).connect(bus);
            s.start(t + delay, Math.random());
            s.stop(t + delay + length);
        };
        // The smack: skin for a flat hand, knuckles for a fist
        crack('bandpass', fist ? 950 : 2100, .6, fist ? 1.5 : 2.2, fist ? .06 : .05);
        crack('lowpass', 600, .7, 1.8, .09);
        // The box: every panel rings at its own pitch and dies fast
        const size = (fist ? .86 : 1) * (.96 + Math.random() * .08);
        for (const [freq, gain, length] of [[118, .9, .26], [214, .85, .24], [337, .7, .2], [492, .5, .16], [745, .34, .12], [1130, .2, .08]]) {
            const o = ctx.createOscillator(), g = ctx.createGain();
            o.type = 'triangle';
            o.frequency.setValueAtTime(freq * size * 1.25, t);
            o.frequency.exponentialRampToValueAtTime(freq * size, t + .03);
            g.gain.setValueAtTime(0, t);
            g.gain.linearRampToValueAtTime(gain * power, t + .002);
            g.gain.exponentialRampToValueAtTime(.0005, t + length * (.8 + power * .4));
            o.connect(g).connect(bus);
            o.start(t);
            o.stop(t + length * 1.5);
        }
        // Whatever is loose inside keeps rattling for a moment
        for (let i = 0; i < 5 + power * 5; i++) {
            crack('bandpass', 1500 + Math.random() * 3200, 7, .7 * (1 - i / 14), .022, .03 + i * .019 + Math.random() * .012);
        }
    },
    // The picture coming back for a split second
    crackle() {
        for (let i = 0; i < 6; i++) burst({ type: 'highpass', freq: 2500, level: .12, length: .02, delay: Math.random() * .12 });
    },
    wipe() {
        burst({ freq: 900 + Math.random() * 900, to: 1500, q: 1.5, level: .07, length: .12 });
    },
    corner() {
        [523, 659, 784, 1047].forEach((f, i) => tone({ type: 'square', freq: f, level: .05, length: .22, delay: i * .09 }));
    },
};

// Rain fades out as the night does; at the last step the birds take over.
export function setNight(progress) {
    if (!ctx) return;
    rainGain.gain.setTargetAtTime(.05 * (1 - progress), ctx.currentTime, 2);
    if (progress >= 1 && !birdsTimer) {
        birdsTimer = setInterval(() => {
            if (Math.random() < .45) return;
            const base = 2400 + Math.random() * 1500;
            for (let i = 0; i < 2 + Math.random() * 4; i++) {
                tone({ freq: base, to: base * (1.1 + Math.random() * .4), level: .02, length: .09, delay: i * .13 });
            }
        }, 900);
    }
}
