/** Keyboard state: held keys for movement, and one-shot presses for actions. */
export class Input {
  private down = new Set<string>();
  private pressed = new Set<string>();
  /** When false (menus are open), keys are ignored. */
  enabled = true;

  constructor(target: Window = window) {
    target.addEventListener('keydown', (e) => {
      if (isTyping(e) || !this.enabled) return;
      if (!e.repeat) this.pressed.add(e.code);
      this.down.add(e.code);
      // Keep Space and arrows from scrolling the page.
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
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

  held(code: string): boolean {
    return this.down.has(code);
  }

  /** True once per key press. Call consumePresses() at the end of each frame. */
  justPressed(code: string): boolean {
    return this.pressed.has(code);
  }

  /** Simulate a key press, for on-screen buttons. */
  press(code: string): void {
    this.pressed.add(code);
  }

  consumePresses(): void {
    this.pressed.clear();
  }

  clear(): void {
    this.down.clear();
    this.pressed.clear();
  }
}

function isTyping(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');
}
