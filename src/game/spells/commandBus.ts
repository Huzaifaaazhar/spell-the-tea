import type { SpellCommand } from './commands';

type Listener = (cmd: SpellCommand) => void;

/** Tiny synchronous pub/sub. Kept outside React so input can fire anywhere. */
class CommandBus {
  private listeners = new Set<Listener>();
  private history: SpellCommand[] = [];

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  dispatch(cmd: SpellCommand) {
    this.history.push(cmd);
    if (this.history.length > 50) this.history.shift();
    for (const fn of this.listeners) fn(cmd);
  }

  recent() {
    return this.history.slice();
  }
}

export const commandBus = new CommandBus();
