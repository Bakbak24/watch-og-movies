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
    thump() {
        tone({ freq: 130, to: 42, level: .8, length: .22 });
        burst({ type: 'lowpass', freq: 700, level: .6, length: .1 });
        burst({ freq: 3100, q: 8, level: .1, length: .25, delay: .03 });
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
