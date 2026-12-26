// The collection. `skipAt` is the second where a dirty disc gives up.
// `ink` is the marker colour, `plastic` the slim case it lives in.
export const DISCS = [
    { id: 'lion', title: 'The Lion King', label: ['THE LION', 'KING'], note: 'GOOD quality!!', plastic: '#ff7a12', ink: '#b3200e', skipAt: 23 },
    { id: 'peter', title: 'Peter Pan', label: ['PETER', 'PAN'], note: 'do not lose', plastic: '#12b886', ink: '#0b5a46', skipAt: 19 },
    { id: 'cind', title: 'Cinderella', label: ['CINDER-', 'ELLA'], note: "Mom's", plastic: '#3b7bff', ink: '#1a2fa8', skipAt: 9 },
    { id: 'snow', title: 'Snow White', label: ['SNOW', 'WHITE'], note: '+ 7 dwarfs', plastic: '#f0326e', ink: '#171717', skipAt: 14 },
    { id: 'panda', title: 'Kung Fu Panda', label: ['KUNG FU', 'PANDA'], note: 'copy of a copy', plastic: '#a6d814', ink: '#111111', skipAt: 20 },
];

// The night moves on one step for every disc you finish.
export const CLOCK = ['23:14', '00:02', '01:37', '03:20', '04:51', '06:08'];
