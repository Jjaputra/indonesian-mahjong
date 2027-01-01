import { expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/storage';
import { SettingsModal } from '../../src/ui/components/SettingsModal';
import { enableHints } from '../../src/ui/table-hints';

const hooks = vi.hoisted(() => ({ slots: [] as unknown[], index: 0 }));
vi.mock('react', async original => ({
  ...await original<typeof import('react')>(),
  useState(initial: unknown) {
    const i = hooks.index++;
    if (!(i in hooks.slots)) hooks.slots[i] = typeof initial === 'function' ? initial() : initial;
    return [hooks.slots[i], (next: unknown) => { hooks.slots[i] = next; }];
  },
  useRef: (current: unknown) => ({ current }),
}));
vi.mock('../../src/ui/pwa-install', () => ({ usePwaInstall: () => ({ state: 'none' }) }));
vi.mock('../../src/ui/table-hints', () => ({
  useHints: () => ({ enabled: true }), hintsEnabled: () => true, enableHints: vi.fn(),
}));

it('cancelling a hint change restores the saved switch and leaves it untouched on save', () => {
  const draw = () => {
    hooks.index = 0;
    const modal = SettingsModal({ settings: DEFAULT_SETTINGS, onSave: vi.fn(), onClose: vi.fn() });
    const section = modal.props.children.props.children[0];
    const toggle = section.props.children.find((child: { props: { label?: string } }) => child.props.label === 'Petunjuk giliran dan klaim');
    const [cancel, save] = modal.props.footer.props.children;
    return { toggle: toggle.props, cancel: cancel.props.onClick, save: save.props.onClick };
  };
  draw().toggle.onChange(false);
  expect(draw().toggle.checked).toBe(false);
  draw().cancel();
  expect(draw().toggle.checked).toBe(true);
  draw().save();
  expect(enableHints).not.toHaveBeenCalled();
});
