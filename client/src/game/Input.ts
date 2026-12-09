/** Keyboard state for movement. Arrow keys and WASD both work. */
export class Input {
  private down = new Set<string>();

  constructor(target: Window = window) {
    target.addEventListener('keydown', (e) => {
      if (isTyping(e)) return;
      this.down.add(e.code);
    });
    target.addEventListener('keyup', (e) => this.down.delete(e.code));
    target.addEventListener('blur', () => this.down.clear());
  }

  /** Forward/right axes in [-1, 1]. */
  axes(): { forward: number; right: number } {
    const k = (...codes: string[]) => (codes.some((c) => this.down.has(c)) ? 1 : 0);
    return {
      forward: k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'),
      right: k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'),
    };
  }

  get sprint(): boolean {
    return this.down.has('ShiftLeft') || this.down.has('ShiftRight');
  }
}

function isTyping(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');
}
