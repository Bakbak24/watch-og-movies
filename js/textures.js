// All surfaces are painted on canvases at start-up, so the room ships without image files.
import * as THREE from '../vendor/three.js';

let seed = 7;
export const rnd = (a = 1, b) => {
    seed = (seed * 16807) % 2147483647;
    const r = seed / 2147483647;
    return b === undefined ? r * a : a + r * (b - a);
};

export function paint(w, h, draw, { repeat, colour = true } = {}) {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    if (repeat) {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(...repeat);
    }
    return t;
}

export const carpet = () => paint(512, 512, (g, w, h) => {
    g.fillStyle = '#7d2f3a';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26000; i++) {
        g.strokeStyle = ['#8f3b46', '#6a2430', '#9c4a50', '#5a1d28'][i % 4];
        g.globalAlpha = .55;
        const x = rnd(w), y = rnd(h), a = rnd(6.3);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(a) * 5, y + Math.sin(a) * 5);
        g.stroke();
    }
}, { repeat: [5, 4] });

export const wallpaper = () => paint(512, 512, (g, w, h) => {
    g.fillStyle = '#7f938a';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#8c9f94';
    for (let x = 0; x < w; x += 128) g.fillRect(x, 0, 64, h);
    g.fillStyle = '#c9b98a';
    for (let x = 0; x < w; x += 64) g.fillRect(x - 1, 0, 2, h);
    g.globalAlpha = .05;
    for (let i = 0; i < 5000; i++) {
        g.fillStyle = i % 2 ? '#000' : '#fff';
        g.fillRect(rnd(w), rnd(h), 2, 2);
    }
}, { repeat: [7, 3] });

export const wood = (base = '#a8622c', dark = '#6f3a14') => paint(1024, 256, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = dark;
    for (let i = 0; i < 150; i++) {
        const y = rnd(h), amp = rnd(2, 9), f = rnd(.002, .008), p = rnd(6);
        g.globalAlpha = rnd(.05, .28);
        g.lineWidth = rnd(.5, 2.4);
        g.beginPath();
        for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x * f + p) * amp);
        g.stroke();
    }
});

export function discLabel(disc) {
    return paint(512, 512, (g, w) => {
        g.fillStyle = '#eceae4';
        g.fillRect(0, 0, w, w);
        g.translate(w / 2, w / 2);
        g.fillStyle = disc.ink;
        g.textAlign = 'center';
        g.save();
        g.rotate(-.05);
        disc.label.forEach((line, i) => {
            const size = Math.min(112, 640 / line.length);
            g.font = `${size}px "Permanent Marker"`;
            g.fillText(line, 0, i ? 156 : -82);
        });
        g.restore();
        g.font = '44px "Gochi Hand"';
        g.rotate(.03);
        g.fillText(disc.note, 0, 208);
        g.strokeStyle = '#c9c6bd';
        g.lineWidth = 3;
        for (const r of [62, 250]) {
            g.beginPath();
            g.arc(0, 0, r, 0, 7);
            g.stroke();
        }
    });
}

export const momsNote = () => paint(256, 256, (g, w, h) => {
    g.fillStyle = '#ffe773';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#26304d';
    g.font = '54px "Gochi Hand"';
    g.textAlign = 'center';
    g.fillText('NO TV', w / 2, 84);
    g.fillText('after 21:00!', w / 2, 142);
    g.font = '42px "Gochi Hand"';
    g.fillText('x mom', w / 2 + 40, 206);
});

// An SVG file as a flat, tintable texture
export async function fromSvg(url, w, h, colour) {
    const img = new Image();
    img.src = url;
    await img.decode();
    return paint(w, h, g => {
        g.drawImage(img, 0, 0, w, h);
        g.globalCompositeOperation = 'source-in';
        g.fillStyle = colour;
        g.fillRect(0, 0, w, h);
    });
}

// Light pattern of a four-pane window with rain running down it
export const windowLight = () => paint(512, 512, (g, w, h) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    g.filter = 'blur(5px)';
    g.fillStyle = '#fff';
    for (const [x, y] of [[112, 90], [264, 90], [112, 262], [264, 262]]) g.fillRect(x, y, 136, 156);
    g.fillStyle = 'rgba(0,0,0,.3)';
    for (let i = 0; i < 60; i++) g.fillRect(rnd(110, 400), rnd(80, 380), rnd(2, 6), rnd(20, 110));
});
