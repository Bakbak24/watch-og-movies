// Your own arm, for percussive maintenance.
import * as THREE from '../vendor/three.js';
import { paint } from './textures.js';
import { tween, wait, ease } from './motion.js';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

// Ways to hit a TV. `fingers` and `back` say which way the hand points and faces.
const BLOWS = {
    // Flat hand against the right side
    side: { at: v3(.515, .95, -.15), fingers: v3(-.2, .95, -.3), back: v3(.74, .05, .62), windUp: v3(.21, .1, .14) },
    // Flat hand on top
    top: { at: v3(.2, 1.255, -.14), fingers: v3(-.35, -.12, -.9), back: v3(.1, .95, .1), windUp: v3(.05, .25, .1) },
    // Fist on top, hammer style, little finger first
    fist: { at: v3(.16, 1.312, -.19), fingers: v3(-.5, -.12, -.85), back: v3(.85, .08, -.5), windUp: v3(.05, .2, .1), fist: true },
};

// What you do to it, angrier every time: [blow, power, seconds of wind-up]
const TANTRUMS = {
    wide: [
        [['side', .75, .15], ['side', .85, .15], ['side', 1, .34]],
        [['side', .8, .12], ['side', .8, .1], ['side', .9, .1], ['top', .9, .16], ['side', 1.15, .36]],
        [['fist', .9, .16], ['fist', .95, .13], ['fist', 1, .13], ['side', 1, .16], ['fist', 1.4, .5]],
    ],
    tall: [
        [['top', .75, .15], ['top', .85, .15], ['top', 1, .34]],
        [['top', .8, .12], ['top', .8, .1], ['fist', .9, .14], ['top', .9, .12], ['fist', 1.15, .36]],
        [['fist', .9, .16], ['fist', .95, .13], ['fist', 1, .13], ['top', 1, .14], ['fist', 1.4, .5]],
    ],
};

export class Hand {
    constructor() {
        const skin = new THREE.MeshStandardMaterial({ color: '#d39a76', roughness: .65, emissive: '#d39a76', emissiveIntensity: .06 });
        const stripes = paint(64, 256, (g, w, h) => {
            for (let y = 0; y < h; y += 16) {
                g.fillStyle = y % 32 ? '#1d2c5e' : '#e9e6df';
                g.fillRect(0, y, w, 16);
            }
        }, { repeat: [1, 2.6] });
        const sleeve = new THREE.MeshStandardMaterial({ map: stripes, roughness: .95 });

        this.group = new THREE.Group();
        this.group.visible = false;
        this.group.scale.setScalar(1.25);
        const add = (geometry, material, x, y, z, turn = 0, bend = 0) => {
            const m = new THREE.Mesh(geometry, material);
            m.position.set(x, y, z);
            m.rotation.set(bend, 0, turn);
            m.castShadow = m.receiveShadow = true;
            this.group.add(m);
            return m;
        };

        // Origin sits in the palm. Fingers run along +y, the back of the hand faces +z.
        add(new THREE.RoundedBoxGeometry(.092, .1, .03, 6, .0149), skin, 0, 0, .015);
        this.fingers = [];
        const fingers = [[-.0345, .052, .012, .09], [-.0115, .06, .0125, .02], [.0115, .055, .012, -.04], [.033, .042, .0105, -.12]];
        for (const [x, length, r, spread] of fingers) {
            const root = new THREE.Group();
            root.position.set(x, .042, .014);
            root.rotation.z = spread;
            const joint = new THREE.CapsuleGeometry(r, length * .62, 8, 18);
            const low = new THREE.Mesh(joint, skin), high = new THREE.Mesh(joint, skin);
            low.position.y = length * .4;
            high.scale.setScalar(.92);
            const tip = new THREE.Group();
            tip.position.y = length * .78;
            high.position.y = length * .3;
            tip.add(high);
            low.castShadow = high.castShadow = true;
            root.add(low, tip);
            this.fingers.push({ root, tip });
            this.group.add(root);
        }
        this.thumb = [
            { mesh: add(new THREE.CapsuleGeometry(.0145, .045, 8, 18), skin, -.052, -.005, .01), open: v3(-.052, -.005, .01), shut: v3(-.045, .02, -.012), turn: .75, shutTurn: .2 },
            { mesh: add(new THREE.CapsuleGeometry(.0125, .03, 8, 18), skin, -.078, .03, .008), open: v3(-.078, .03, .008), shut: v3(-.022, .035, -.045), turn: .4, shutTurn: -1.2 },
        ];
        this.curl(0);
        add(new THREE.CapsuleGeometry(.027, .08, 8, 24), skin, 0, -.075, .015).scale.z = .8;
        const arm = new THREE.CylinderGeometry(.043, .095, 1.8, 40, 1);
        add(arm, sleeve, 0, -1.01, .015);
        add(new THREE.TorusGeometry(.04, .0065, 12, 40), sleeve, 0, -.112, .015).rotation.x = Math.PI / 2;
    }

    // Runs a whole outburst. `impact(power, blow, last)` fires on every contact.
    async beat(anger, tall, impact) {
        const plan = TANTRUMS[tall ? 'tall' : 'wide'];
        const blows = plan[Math.min(anger, plan.length - 1)];
        const hand = this.group;
        let from = null;
        const travel = (seconds, to, curve) => {
            const p0 = from.position, q0 = from.rotation, c0 = from.curl;
            from = to;
            return tween(seconds, t => {
                hand.position.lerpVectors(p0, to.position, t);
                hand.quaternion.slerpQuaternions(q0, to.rotation, t);
                this.curl(c0 + (to.curl - c0) * t);
            }, curve);
        };

        for (const [i, [name, power, windUp]] of blows.entries()) {
            const b = BLOWS[name], last = i === blows.length - 1;
            const z = b.back.clone().normalize();
            const y = b.fingers.clone().addScaledVector(z, -b.fingers.dot(z)).normalize();
            const flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z));
            const axis = b.fist ? v3(0, 0, 1) : v3(1, 0, 0);
            const cocked = flat.clone().multiply(new THREE.Quaternion().setFromAxisAngle(axis, b.fist ? .5 : .6 * power));
            // Nobody hits the same spot twice
            const at = b.at.clone().add(v3(0, name === 'side' ? (Math.random() - .5) * .12 : 0, (Math.random() - .5) * .03));
            if (name !== 'side') at.x += (Math.random() - .5) * .16;
            const curl = b.fist ? 1 : 0;
            const raised = { position: at.clone().addScaledVector(b.windUp, last ? 1.25 : .8 * power), rotation: cocked, curl };
            if (!from) {
                from = { ...raised, position: raised.position.clone().add(v3(.5, name === 'side' ? -.35 : .3, .3)) };
                hand.position.copy(from.position);
                hand.quaternion.copy(from.rotation);
                hand.visible = true;
            }
            await travel(windUp, raised, ease.out);
            if (last) await wait(.13);
            await travel(.055, { position: at, rotation: flat, curl }, ease.in);
            impact(power, name, last);
            await wait(last ? .2 : .045);
        }
        const away = { position: from.position.clone().add(v3(.75, .1, .5)), rotation: from.rotation, curl: from.curl };
        await travel(.35, away);
        hand.visible = false;
    }

    curl(amount) {
        for (const { root, tip } of this.fingers) {
            root.rotation.x = -1.5 * amount;
            tip.rotation.x = -.12 - 1.65 * amount;
        }
        this.thumb.forEach(t => {
            t.mesh.position.lerpVectors(t.open, t.shut, amount);
            t.mesh.rotation.z = t.turn + (t.shutTurn - t.turn) * amount;
        });
    }
}
