// Tiny frame-driven tween helper, so all motion shares the render clock.
const running = new Set();

export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

export const ease = {
    inOut: t => (t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
    out: t => 1 - (1 - t) ** 3,
    in: t => t ** 3,
    linear: t => t,
};

export function tween(seconds, update, curve = ease.inOut) {
    return new Promise(done => running.add({ t: 0, seconds, update, curve, done }));
}

export const wait = seconds => tween(seconds, () => { }, ease.linear);

export function stepTweens(dt) {
    for (const job of [...running]) {
        job.t = Math.min(1, job.t + dt / job.seconds);
        job.update(job.curve(job.t));
        if (job.t === 1) {
            running.delete(job);
            job.done();
        }
    }
}

export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const damp = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));
