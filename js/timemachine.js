// Takes you from the 2024 page to the 2026 one. It is a normal link; this only adds the ride.
(function () {
    const machine = document.getElementById('time-machine');
    const dial = machine.querySelector('.now .year');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const START = Number(dial.textContent), RIDE = 1700;
    let ready = false;

    // Fetch the heavy part as soon as someone reaches for the button
    function warmUp() {
        if (ready) return;
        ready = true;
        for (const href of ['remastered/', 'remastered/vendor/three.js']) {
            document.head.append(Object.assign(document.createElement('link'), { rel: 'prefetch', href }));
        }
    }
    machine.addEventListener('pointerenter', warmUp);
    machine.addEventListener('focus', warmUp);

    function whoosh() {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        const ctx = new Ctx(), end = ctx.currentTime + RIDE / 1000;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(.001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(.12, end - .1);
        gain.gain.linearRampToValueAtTime(0, end);
        gain.connect(ctx.destination);
        for (const [type, from, to] of [['sawtooth', 45, 420], ['sine', 180, 2400]]) {
            const o = ctx.createOscillator();
            o.type = type;
            o.frequency.setValueAtTime(from, ctx.currentTime);
            o.frequency.exponentialRampToValueAtTime(to, end);
            o.connect(gain);
            o.start();
            o.stop(end);
        }
    }

    machine.addEventListener('click', function (e) {
        // Leave "open in new tab" and friends alone
        if (e.metaKey || e.ctrlKey || e.shiftKey || still) return;
        e.preventDefault();
        if (document.body.classList.contains('travelling')) return;
        warmUp();
        document.querySelectorAll('video').forEach(v => v.pause());
        document.body.classList.add('travelling');
        whoosh();
        const from = performance.now();
        const spin = setInterval(function () {
            const t = (performance.now() - from) / RIDE;
            // The dial overshoots into nonsense before it finds the right year
            dial.textContent = t < .75 ? 1000 + Math.floor(Math.random() * 8999) : START + 2;
        }, 60);
        setTimeout(function () {
            clearInterval(spin);
            try { sessionStorage.setItem('time-travel', '1'); } catch { /* private mode: arrive without the flash */ }
            location.href = machine.href;
        }, RIDE);
    });

    // Coming back with the browser's back button: put everything where it was
    addEventListener('pageshow', function () {
        document.body.classList.remove('travelling');
        dial.textContent = START;
    });
})();
