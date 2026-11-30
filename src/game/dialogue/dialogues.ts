import type { CampaignData } from '../campaign/types';
import type { DialogueNode, DialogueScript } from './types';

/**
 * All conversations. `dialogueFor` picks what a character says given the
 * campaign state: mission dialogue first, then optional chatter and lore
 * branches. Lines are short so conversations stay quick.
 */

const active = (c: CampaignData, id: string, stage?: number) => c.missions[id]?.status === 'active' && (stage === undefined || c.missions[id].stage === stage);
const done = (c: CampaignData, id: string) => c.missions[id]?.status === 'completed';

const script = (id: string, npc: string, nodes: Record<string, DialogueNode>, counts = true): DialogueScript => ({ id, npc, start: 'start', nodes, counts });

// ------------------------------------------------------------------ shared lore branches
const WONG_LORE: Record<string, DialogueNode> = {
  ask: {
    lines: [{ speaker: 'wong', text: 'Ask, then. Briefly. The Orrery will not repair itself while we chat.' }],
    choices: [
      { text: 'What is the Orrery, really?', next: 'orrery' },
      { text: 'Who taught you to cook?', next: 'cook' },
      { text: 'Nothing. Carry on.', next: 'bye' },
    ],
  },
  orrery: {
    lines: [
      { speaker: 'wong', text: 'Nine rings for nine spheres of reality. Every master before you has called it decorative.', gesture: 'open' },
      { speaker: 'wong', text: 'Every master before you was wrong, but politely so.' },
    ],
    next: 'ask',
    lore: 'orrery',
  },
  cook: {
    lines: [
      { speaker: 'wong', text: 'A monk in Kamar-Taj who believed hunger was a distraction from enlightenment.', gesture: 'think' },
      { speaker: 'wong', text: 'He was very enlightened, and very thin. I taught myself.' },
    ],
    next: 'ask',
  },
  bye: { lines: [{ speaker: 'wong', text: 'Go. And close the door properly this time.', gesture: 'nod' }] },
};

function wong(c: CampaignData): DialogueScript {
  if (active(c, 'm1-tremor', 2))
    return script('wong-m1', 'wong', {
      start: {
        lines: [
          { speaker: 'wong', text: 'You felt it too. Every clock in the house stopped at 4:17.', gesture: 'open' },
          { speaker: 'strange', text: 'The Orrery has a crack running all the way through one ring.' },
          { speaker: 'wong', text: 'Then something has pushed against the walls between worlds, hard enough to break a lock that has held for centuries.', gesture: 'think' },
          { speaker: 'wong', text: 'The cloak has been restless upstairs since it happened. Go and see what it wants.', gesture: 'point' },
        ],
      },
    });
  if (active(c, 'm1-wards', 4))
    return script('wong-m1-ready', 'wong', {
      start: {
        lines: [
          { speaker: 'wong', text: 'Acceptable. Your shield went up late twice. Out there, late means hurt.', gesture: 'nod' },
          { speaker: 'wong', text: 'One more thing: an eldritch whip. Close your fist and sweep it sideways. It is for things too fast to argue with.' },
          { speaker: 'wong', text: 'The front doors are unsealed. The disturbance is on Bleecker Street. Go.', gesture: 'point' },
        ],
      },
    });
  if (active(c, 'm1-wards'))
    return script('wong-m1-drill', 'wong', { start: { lines: [{ speaker: 'wong', text: 'Shield first. Then a blast. Then try not to break the sentinel’s face. It took me a week.', gesture: 'open' }] } }, false);
  if (active(c, 'm2-library', 0))
    return script('wong-m2', 'wong', {
      start: {
        lines: [
          { speaker: 'strange', text: 'The shard fits the Orrery. The edge is clean. Someone cut it.' },
          { speaker: 'wong', text: 'Then whoever did it knew exactly what the Orrery is. Very few people do.', gesture: 'think' },
          { speaker: 'wong', text: 'There are three accounts of it in the library: the Ledger of Agamotto’s students, the Kamar-Taj survey, and the Bleecker deed.' },
          { speaker: 'wong', text: 'Read them, and then find Maya. She thinks I don’t know she has been training at night.', gesture: 'shrug' },
        ],
      },
    });
  if (active(c, 'm2-archive', 0))
    return script('wong-archive-hint', 'wong', {
      start: {
        lines: [
          { speaker: 'wong', text: 'The Sanctum keeps its oldest records where only a careful hand can reach.', gesture: 'point' },
          { speaker: 'wong', text: 'The highest shelf in the library. A codex that does not quite belong there. Try lifting it with your mind instead of a ladder.' },
        ],
      },
    }, false);
  if (active(c, 'm2-archive', 3))
    return script('wong-voss', 'wong', {
      start: {
        lines: [
          { speaker: 'strange', text: 'Kaelen Voss signed the archive out eleven years ago. The ledger says he never brought the key back.' },
          { speaker: 'wong', text: 'Voss. He was the most gifted student Kamar-Taj had seen in a generation. He believed the walls between worlds were cruel.', gesture: 'think' },
          { speaker: 'wong', text: 'He left the order when they would not let him test that belief.' },
          { speaker: 'wong', text: 'Take this. The Sling Ring. The Gate in the portal chamber is attuned to Concord Square now. The fractures are spreading.', gesture: 'open' },
        ],
        events: [{ type: 'flag', id: 'has-sling-ring' }],
      },
    });
  if (done(c, 'm5-seamwright') && !done(c, 'm5-epilogue'))
    return script('wong-epilogue', 'wong', {
      start: {
        lines: [
          { speaker: 'wong', text: 'The clocks started again at 4:17. Exactly the minute they stopped. I find that very tidy.', gesture: 'nod' },
          { speaker: 'strange', text: 'Voss is folded into a single moment that never ends. The Orrery will hold him.' },
          { speaker: 'wong', text: 'Then let it hold him. You did well. Somewhat recklessly, but well.', gesture: 'bow' },
          { speaker: 'wong', text: 'Breakfast is in an hour. Do not open any portals in the kitchen.', gesture: 'shrug' },
        ],
      },
    });
  // Ambient + optional lore.
  return script(
    'wong-idle',
    'wong',
    {
      start: { lines: [{ speaker: 'wong', text: c.chapter >= 3 ? 'The Gate holds. Go where you are needed.' : 'The Orrery is quieter when you are near it. I do not like what that implies.' }], choices: [{ text: 'I have questions.', next: 'ask' }, { text: 'Later, Wong.', next: 'bye' }] },
      ...WONG_LORE,
    },
    false,
  );
}

function maya(c: CampaignData): DialogueScript {
  if (active(c, 'm2-library', 2))
    return script('maya-intro', 'maya', {
      start: {
        lines: [
          { speaker: 'maya', text: 'Doctor! I wasn’t, um, practising after hours. Again.', gesture: 'shrug' },
          { speaker: 'strange', text: 'Wong knows. He says you’re good.' },
          { speaker: 'maya', text: 'He said that? Out loud?', gesture: 'cheer' },
          { speaker: 'maya', text: 'Then let me help. I set up seven trial sigils. The telekinesis trial and the binding trial teach exactly what you’ll need out there.', gesture: 'point' },
        ],
      },
    });
  if (active(c, 'm2-trials', 1))
    return script('maya-trials-done', 'maya', {
      start: {
        lines: [
          { speaker: 'maya', text: 'That was clean. Cleaner than mine, which is annoying.', gesture: 'nod' },
          { speaker: 'maya', text: 'I noticed something, though. The wards hum louder near the library, like something behind the shelves is trying not to be found.', gesture: 'think' },
        ],
      },
    });
  return script(
    'maya-idle',
    'maya',
    {
      start: {
        lines: [{ speaker: 'maya', text: 'Each sigil runs a different trial. Touch one to begin. Gold marks go in the record book!', gesture: 'open' }],
        choices: [
          { text: 'Any advice for the gesture trial?', next: 'tips' },
          { text: 'How did you find the Sanctum?', next: 'story' },
          { text: 'Thanks, Maya.', next: 'bye' },
        ],
      },
      tips: {
        lines: [
          { speaker: 'maya', text: 'Keep your hand in the light, palm square to the camera. Slow, clear movements beat fast ones.', gesture: 'open' },
          { speaker: 'maya', text: 'And if a gesture misfires, adjust its strictness at the Mirror of Hands in the foyer.' },
        ],
        next: 'start',
      },
      story: {
        lines: [
          { speaker: 'maya', text: 'I followed a door that wasn’t there yesterday. Wong made me tea and said I could stay if I dusted the relics.', gesture: 'shrug' },
          { speaker: 'maya', text: 'That was two years ago. I’m still dusting the relics.' },
        ],
        next: 'start',
        lore: 'maya',
      },
      bye: { lines: [{ speaker: 'maya', text: 'Good luck out there!', gesture: 'wave' }] },
    },
    false,
  );
}

function theo(c: CampaignData): DialogueScript {
  if (active(c, 'm1-street', 1))
    return script('theo-m1', 'theo', {
      start: {
        lines: [
          { speaker: 'theo', text: 'Doc! Thirty years on this corner and I’ve never seen the sky do that.', gesture: 'point' },
          { speaker: 'theo', text: 'Four in the morning, there was a sound like a church bell cracking. Then the air over at Thompson started to shimmer.' },
          { speaker: 'theo', text: 'Something came out of it on all fours. It went for the pigeons. Then it looked at me.', gesture: 'cower' },
          { speaker: 'strange', text: 'Stay by your stand, Theo. I’ll handle it.' },
        ],
      },
    });
  return script(
    'theo-idle',
    'theo',
    {
      start: {
        lines: [{ speaker: 'theo', text: c.chapter >= 3 ? 'Every paper says “gas leak”. Nobody believes the papers, Doc.' : 'Morning, Doc. Paper? It’s all about the sky today.', gesture: 'open' }],
        choices: [
          { text: 'What’s the word on the street?', next: 'rumour' },
          { text: 'See you, Theo.', next: 'bye' },
        ],
      },
      rumour: {
        lines: [
          { speaker: 'theo', text: 'Folks say there’s an old guy who walks the rooftops on Thompson at night. Leaves little brass things up there.', gesture: 'think' },
          { speaker: 'theo', text: 'And the statue in the square broke last winter. Some kid swears it was holding something.' },
        ],
        next: 'start',
        lore: 'rooftops',
      },
      bye: { lines: [{ speaker: 'theo', text: 'Watch yourself, Doc.', gesture: 'wave' }] },
    },
    false,
  );
}

function ruiz(c: CampaignData): DialogueScript {
  if (active(c, 'm3-streets', 0))
    return script('ruiz-m3', 'ruiz', {
      start: {
        lines: [
          { speaker: 'ruiz', text: 'You’re the guy from the big house on Bleecker. The one my captain says doesn’t exist.', gesture: 'think' },
          { speaker: 'strange', text: 'Your captain is mostly right. What do you have?' },
          { speaker: 'ruiz', text: 'Three of those cracks. One on Laurel Street, one in Mercer Alley with people trapped behind it, one up on the roofs over Thompson.', gesture: 'point' },
          { speaker: 'ruiz', text: 'My people hold the line. You do the part with the glowing hands. Deal?', gesture: 'open' },
        ],
      },
    });
  if (active(c, 'm3-streets', 2))
    return script('ruiz-report', 'ruiz', {
      start: {
        lines: [
          { speaker: 'ruiz', text: 'All three are closed. My guys stopped crossing themselves about ten minutes ago.', gesture: 'nod' },
          { speaker: 'strange', text: 'They were all stitched open from the same place. Concord Square.' },
          { speaker: 'ruiz', text: 'The square’s been sealed since midnight. Whatever’s in there, nobody’s seen it and come back to describe it.', gesture: 'point' },
        ],
      },
    });
  if (c.chapter < 3)
    return script('ruiz-early', 'ruiz', { start: { lines: [{ speaker: 'ruiz', text: 'Street’s closed, sir. Gas leak. That’s the official story, and I’m sticking to it.', gesture: 'shrug' }] } }, false);
  return script(
    'ruiz-idle',
    'ruiz',
    {
      start: {
        lines: [{ speaker: 'ruiz', text: 'Need something, Doctor? I’ve got a precinct full of people who think I’m losing it.', gesture: 'open' }],
        choices: [
          { text: 'How are you holding up?', next: 'how' },
          { text: 'Carry on, Detective.', next: 'bye' },
        ],
      },
      how: { lines: [{ speaker: 'ruiz', text: 'Honestly? Better than if you hadn’t shown up. Don’t let it go to your head.', gesture: 'nod' }], next: 'start' },
      bye: { lines: [{ speaker: 'ruiz', text: 'Stay safe.', gesture: 'nod' }] },
    },
    false,
  );
}

function archivist(c: CampaignData): DialogueScript {
  if (active(c, 'm4-mystic', 1))
    return script('archivist-m4', 'archivist', {
      start: {
        lines: [
          { speaker: 'archivist', text: 'Another student from Bleecker Street. The last one left with a key that was not his.', gesture: 'open' },
          { speaker: 'strange', text: 'Kaelen Voss. What did he take from here?' },
          { speaker: 'archivist', text: 'Knowledge, which cannot be taken back. Four seals guard the Warden’s threshold. He broke them in a single night.', gesture: 'think' },
          { speaker: 'archivist', text: 'You will need to leave your body to break the last one. I will show you how: press your palms together, then let them drift apart.', gesture: 'bow' },
        ],
      },
    });
  if (active(c, 'm4-mystic', 5))
    return script('archivist-truth', 'archivist', {
      start: {
        lines: [
          { speaker: 'archivist', text: 'You carry two shards now. You have earned the truth about them.', gesture: 'open' },
          { speaker: 'archivist', text: 'The Orrery is not a map of the nine spheres. It is the lock that keeps them apart. Each ring holds one world away from the next.' },
          { speaker: 'strange', text: 'And Voss is turning the rings.' },
          { speaker: 'archivist', text: 'He is weaving them. In the Dark Dimension he has strung a loom between the worlds. Tear it down, and learn to tear space itself: draw your hands apart, sharply.', gesture: 'point' },
        ],
      },
    });
  return script(
    'archivist-idle',
    'archivist',
    {
      start: {
        lines: [{ speaker: 'archivist', text: 'The Proving Grounds remember every student. They will remember you.', gesture: 'none' }],
        choices: [
          { text: 'Who built this place?', next: 'built' },
          { text: 'Farewell.', next: 'bye' },
        ],
      },
      built: { lines: [{ speaker: 'archivist', text: 'Masters whose names were worn away by the weather of a thousand worlds. Only the trials are left.', gesture: 'think' }], next: 'start', lore: 'proving' },
      bye: { lines: [{ speaker: 'archivist', text: 'Go carefully, student.', gesture: 'bow' }] },
    },
    false,
  );
}

function trapped(npc: string, c: CampaignData): DialogueScript {
  const freed = c.flags.includes('alley-freed');
  return script(
    `${npc}-talk`,
    npc,
    { start: { lines: [{ speaker: npc, text: freed ? 'You lifted that whole pile like it was paper! Thank you!' : 'We can’t get past the rubble! Please, the thing in the crack keeps looking at us!', gesture: freed ? 'cheer' : 'cower' }] } },
    false,
  );
}

export function dialogueFor(npc: string, c: CampaignData): DialogueScript | null {
  switch (npc) {
    case 'wong':
      return wong(c);
    case 'maya':
      return maya(c);
    case 'theo':
      return theo(c);
    case 'ruiz':
      return ruiz(c);
    case 'archivist':
      return archivist(c);
    default:
      if (npc.startsWith('civ-trapped')) return trapped(npc, c);
      return null;
  }
}

export const SPEAKER_NAMES: Record<string, string> = {
  strange: 'Doctor Strange',
  wong: 'Wong',
  maya: 'Maya Okafor',
  theo: 'Theo',
  ruiz: 'Det. Ruiz',
  archivist: 'The Archivist',
  voss: 'Kaelen Voss',
};
