// Your own arm, for percussive maintenance.
import * as THREE from '../vendor/three.js';
import { paint } from './textures.js';
import { tween, wait, ease } from './motion.js';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

// Where the slap lands. `fingers` and `back` say which way the hand points and faces.
const SLAPS = {
    // Landscape: flat against the right side of the TV
    side: { at: v3(.515, .95, -.15), fingers: v3(-.2, .95, -.3), back: v3(.74, .05, .62), windUp: v3(.13, .05, .1), away: v3(.7, -.5, .4) },
    // Portrait: the sides are off screen, so it comes down on top
    top: { at: v3(.2, 1.255, -.14), fingers: v3(-.35, -.12, -.9), back: v3(.1, .95, .1), windUp: v3(.08, .24, .06), away: v3(.6, .75, .5) },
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
        const fingers = [[-.0345, .052, .012, .09], [-.0115, .06, .0125, .02], [.0115, .055, .012, -.04], [.033, .042, .0105, -.12]];
        for (const [x, length, r, spread] of fingers) {
            const root = new THREE.Group();
            root.position.set(x, .042, .014);
            root.rotation.z = spread;
            const joint = new THREE.CapsuleGeometry(r, length * .62, 8, 18);
            const low = new THREE.Mesh(joint, skin), high = new THREE.Mesh(joint, skin);
            low.position.y = length * .4;
            high.scale.setScalar(.92);
            high.position.set(0, length * 1.02, -.002);
            high.rotation.x = -.12;
            low.castShadow = high.castShadow = true;
            root.add(low, high);
            this.group.add(root);
        }
        add(new THREE.CapsuleGeometry(.0145, .045, 8, 18), skin, -.052, -.005, .01, .75);
        add(new THREE.CapsuleGeometry(.0125, .03, 8, 18), skin, -.078, .03, .008, .4);
        add(new THREE.CapsuleGeometry(.027, .08, 8, 24), skin, 0, -.075, .015).scale.z = .8;
        const arm = new THREE.CylinderGeometry(.043, .095, 1.8, 40, 1);
        add(arm, sleeve, 0, -1.01, .015);
        add(new THREE.TorusGeometry(.04, .0065, 12, 40), sleeve, 0, -.112, .015).rotation.x = Math.PI / 2;
    }

    // Swings in, calls `impact` on contact, and pulls back
    async slap(where, impact) {
        const s = SLAPS[where], hand = this.group;
        const z = s.back.clone().normalize();
        const y = s.fingers.clone().addScaledVector(z, -s.fingers.dot(z)).normalize();
        const flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z));
        // Cocked back at the wrist before it lands
        const cocked = flat.clone().multiply(new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), .45));
        const raised = s.at.clone().add(s.windUp), hidden = s.at.clone().add(s.away);
        const move = (from, to, q0, q1) => t => {
            hand.position.lerpVectors(from, to, t);
            hand.quaternion.slerpQuaternions(q0, q1, t);
        };

        move(hidden, raised, cocked, cocked)(0);
        hand.visible = true;
        await tween(.34, move(hidden, raised, cocked, cocked), ease.out);
        await wait(.07);
        await tween(.1, move(raised, s.at, cocked, flat), ease.in);
        impact();
        await wait(.16);
        await tween(.42, move(s.at, hidden, flat, cocked));
        hand.visible = false;
    }
}
