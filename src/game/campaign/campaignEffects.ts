import { campaign } from './campaignStore';
import { missionById, CHAPTERS } from './missions';
import { RANK_NAMES } from './missionLogic';
import { useBanners } from '../ui/storyBanners';
import { AudioManager } from '../audio/AudioManager';
import { useCinematic } from '../cinematics/cinematicStore';
import { archiveReveal, chapterIntro, cloakCinematic, endingCinematic } from '../cinematics/library';
import { SpellSystem } from '../spells/SpellSystem';
import { useRegion } from '../regions/regions';
import { playerState } from '../player/playerState';
import { SPELL_INFO, type SpellCommandType } from '../spells/commands';
import { useProgress } from '../state/progressStore';
import { getGame } from '../state/gameStore';
import { REGION_INFO } from '../regions/regions';
import { saveHooks } from '../save/saveHooks';
import { useSettings } from '../state/settingsStore';
import type { CampaignEffect } from './types';

/** Story beats tied to specific objectives completing. */
const ON_OBJECTIVE: Record<string, () => void> = {
  'm1-tremor:cloak': () => useCinematic.getState().play(cloakCinematic(() => getGame().toast('The cloak settles on your shoulders. Hold Space while falling to glide.'))),
  // Closing the convergence: the ending plays, and you wake in the Sanctum.
  'm5-seamwright:heart': () =>
    useCinematic.getState().play(
      endingCinematic(() => {
        SpellSystem.releaseAll();
        useRegion.getState().setCurrent('sanctum');
        playerState.mode = 'physical';
        playerState.teleport = { position: [0, 0.05, 12.5], yaw: 0, pitch: 0 };
      }),
    ),
};

function spellHint(s: SpellCommandType) {
  const info = SPELL_INFO[s];
  return `${info.gesture}. Keyboard: ${info.keyboard}.`;
}

let installed = false;

/**
 * Turns campaign effects into presentation: banners, stingers, cinematics,
 * mastery rewards and autosaves. Installed once at boot.
 */
export function installCampaignEffects() {
  if (installed) return;
  installed = true;
  campaign.onEffects((fx: CampaignEffect[]) => {
    let save = false;
    for (const e of fx) {
      switch (e.kind) {
        case 'mission-start': {
          const m = missionById(e.mission);
          if (!m) break;
          useBanners.getState().push({ kind: 'mission-start', kicker: m.kind === 'side' ? 'Side mission' : `Chapter ${Math.min(5, m.chapter)} · New mission`, title: m.title, body: m.intro, ms: 6500 });
          break;
        }
        case 'objective-complete':
          AudioManager.stinger('objective');
          ON_OBJECTIVE[`${e.mission}:${e.objective}`]?.();
          save = true;
          break;
        case 'objective-failed':
          AudioManager.stinger('fail');
          getGame().toast(e.objective === 'diner' ? 'They reached the diner. Hold them back — try again.' : 'Objective failed. Try again.');
          break;
        case 'mission-complete': {
          const m = missionById(e.mission);
          if (!m) break;
          AudioManager.stinger('mission');
          useBanners.getState().push({ kind: 'mission-complete', kicker: 'Mission complete', title: m.title, body: m.outcome, ms: 7000 });
          for (const [spell, xp] of Object.entries(m.rewards.mastery ?? {})) useProgress.getState().award(spell as SpellCommandType, xp as number);
          save = true;
          break;
        }
        case 'unlock-spell':
          AudioManager.stinger('spell');
          useBanners.getState().push({ kind: 'spell', kicker: 'New spell learned', title: SPELL_INFO[e.spell].name, body: spellHint(e.spell), spell: e.spell, ms: 7000 });
          break;
        case 'unlock-region':
          getGame().toast(`The Gate of Many Worlds can now open to ${REGION_INFO[e.region].name}.`);
          break;
        case 'chapter':
          if (e.chapter <= CHAPTERS.length) {
            const seen = useCinematic.getState().seen.includes(`chapter-${e.chapter}`);
            if (!(seen && useSettings.getState().skipSeenCinematics)) useCinematic.getState().play(chapterIntro(e.chapter));
          }
          save = true;
          break;
        case 'xp':
          if (e.rankUp !== null) {
            AudioManager.stinger('rank');
            useBanners.getState().push({ kind: 'rank', kicker: 'Sorcerer rank', title: RANK_NAMES[e.rankUp], body: 'Your control of the mystic arts deepens.' });
          }
          break;
        case 'flag':
          if (e.flag === 'archive-open') useCinematic.getState().play(archiveReveal(), { once: true });
          break;
      }
    }
    if (save) void saveHooks.persist();
  });
}
