export interface LoreEntry {
  id: string;
  title: string;
  kicker: string;
  body: string;
}

export const LORE: Record<string, LoreEntry> = {
  portrait: {
    id: 'portrait',
    kicker: 'Foyer portrait',
    title: 'A former master of the house',
    body: 'The brass plate has been polished blank. Whoever sat for this painting asked to be remembered only by the house they kept. Their eyes follow you to the door, then politely look away.',
  },
  orrery: {
    id: 'orrery',
    kicker: 'Great hall',
    title: 'Orrery of the Nine Spheres',
    body: 'Each ring tracks a neighbouring dimension rather than a planet. When two rings align, the walls between those worlds thin. Tonight, three of them are drifting toward one another.',
  },
  codex: {
    id: 'codex',
    kicker: 'Library',
    title: 'The Codex of Quiet Doors',
    body: 'A primer for apprentices. “Every spell is a door. The hand is the key, the will is the turning, and the word is only there to keep you honest.” The margins are full of corrections in at least six handwritings.',
  },
  slingring: {
    id: 'slingring',
    kicker: 'Library',
    title: 'Treatise on sling rings',
    body: 'Two fingers through the ring, a destination held clearly in mind, and a circle traced with the other hand. Draw it too small and you will step through sideways. Draw it in anger and you may not like where it opens.',
  },
  globe: {
    id: 'globe',
    kicker: 'Library',
    title: 'Celestial globe',
    body: 'The constellations on its surface rearrange themselves whenever you blink. One of them looks unsettlingly like a hand reaching out.',
  },
  gate: {
    id: 'gate',
    kicker: 'Portal chamber',
    title: 'The Gate of Many Worlds',
    body: 'The ring hums under your palm and the air tastes of copper. Its wards are sealed from the other side. Something out there is knocking.',
  },
  orb: {
    id: 'orb',
    kicker: 'Hall of relics',
    title: 'Orb of Tamed Storms',
    body: 'A thunderhead the size of an apple, bottled by a sorcerer who grew tired of losing picnics. It still rumbles when someone lies nearby.',
  },
  staff: {
    id: 'staff',
    kicker: 'Hall of relics',
    title: 'Staff of the Watchful Moon',
    body: 'Carved from a single branch of silver ash. In moonlight it shows the path you walked an hour ago, which is less useful than it sounds and more unsettling.',
  },
  gauntlet: {
    id: 'gauntlet',
    kicker: 'Hall of relics',
    title: 'Gauntlet of Ashen Hours',
    body: 'It can hold back a single minute, once a day, for as long as the wearer can bear the heat. The inside of the cuff is scorched black.',
  },
  mask: {
    id: 'mask',
    kicker: 'Hall of relics',
    title: 'Mask of the Quiet King',
    body: 'Whoever wears it cannot be heard, by people or by spells. The king who commissioned it was never heard from again, which may have been the point.',
  },
  cloak: {
    id: 'cloak',
    kicker: 'Hall of relics',
    title: 'The crimson cloak',
    body: 'It is not on the stand so much as waiting near it. As you approach, one corner of the collar lifts, considers you, and settles again. Not yet, it seems to say.',
  },
  maya: {
    id: 'maya',
    kicker: 'Training hall',
    title: 'Maya Okafor',
    body: 'An apprentice who found the Sanctum by following a door that had not been there the day before. She has been dusting the relics for two years, and practising with them for slightly less.',
  },
  rooftops: {
    id: 'rooftops',
    kicker: 'Bleecker Street rumours',
    title: 'The rooftop walker',
    body: 'Theo swears an old man walks the roofs over Thompson Street at night and leaves little brass things behind. The statue in Concord Square broke last winter; a child says it was holding something when it fell.',
  },
  proving: {
    id: 'proving',
    kicker: 'The Mystic Realm',
    title: 'The Proving Grounds',
    body: 'Built by masters whose names the weather of a thousand worlds wore away. Only the trials remain, and a keeper who remembers every student who ever failed them, and the few who did not.',
  },
};
