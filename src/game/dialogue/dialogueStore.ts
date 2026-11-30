import { create } from 'zustand';
import type { DialogueLine, DialogueNode, DialogueScript } from './types';
import { dialogueFor } from './dialogues';
import { campaign, useCampaign } from '../campaign/campaignStore';
import { getGame } from '../state/gameStore';
import { LORE } from '../../data/lore';

interface DialogueState {
  script: DialogueScript | null;
  nodeId: string;
  line: number;
  /** Characters revealed of the current line (typewriter). */
  shown: number;
  start: (npcId: string) => boolean;
  /** Continue: finish the typewriter, or go to the next line / node. */
  advance: () => void;
  choose: (index: number) => void;
  /** Skips to the end, still applying every node's consequences. */
  skip: () => void;
  end: () => void;
  startedAt: number;
}

export const useDialogue = create<DialogueState>((set, get) => {
  const finishNode = (node: DialogueNode) => {
    for (const e of node.events ?? []) campaign.emit(e);
    if (node.lore && LORE[node.lore]) getGame().discoverLore(node.lore);
  };
  return {
    script: null,
    nodeId: 'start',
    line: 0,
    shown: 0,
    startedAt: 0,
    start: (npcId) => {
      const s = dialogueFor(npcId, useCampaign.getState().data);
      if (!s) return false;
      set({ script: s, nodeId: s.start, line: 0, shown: 0, startedAt: performance.now() });
      getGame().setStory('dialogue');
      return true;
    },
    advance: () => {
      const { script, nodeId, line, shown } = get();
      if (!script) return;
      const node = script.nodes[nodeId];
      const cur = node.lines[line];
      if (cur && shown < cur.text.length) {
        set({ shown: cur.text.length });
        return;
      }
      if (line + 1 < node.lines.length) {
        set({ line: line + 1, shown: 0 });
        return;
      }
      if (node.choices?.length) return; // waiting for a choice
      finishNode(node);
      if (node.next && script.nodes[node.next]) set({ nodeId: node.next, line: 0, shown: 0 });
      else get().end();
    },
    choose: (index) => {
      const { script, nodeId } = get();
      if (!script) return;
      const node = script.nodes[nodeId];
      const c = node.choices?.[index];
      if (!c) return;
      finishNode(node);
      if (script.nodes[c.next]) set({ nodeId: c.next, line: 0, shown: 0 });
      else get().end();
    },
    skip: () => {
      const { script } = get();
      if (!script) return;
      let id: string | undefined = get().nodeId;
      const seen = new Set<string>();
      while (id && script.nodes[id] && !seen.has(id)) {
        seen.add(id);
        const node: DialogueNode = script.nodes[id];
        // Optional branches (choices) are not taken when skipping.
        if (node.choices?.length) break;
        finishNode(node);
        id = node.next;
      }
      get().end();
    },
    end: () => {
      const { script } = get();
      if (!script) return;
      set({ script: null, line: 0, shown: 0 });
      if (getGame().story === 'dialogue') getGame().setStory(null);
      if (script.counts !== false) campaign.emit({ type: 'talk', id: script.npc });
    },
  };
});

export function currentLine(): DialogueLine | null {
  const { script, nodeId, line } = useDialogue.getState();
  return script?.nodes[nodeId]?.lines[line] ?? null;
}
