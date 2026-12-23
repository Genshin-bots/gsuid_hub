import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createNestedPopoverTracker } from './modal-overlay-context';

const uiDir = path.resolve(__dirname);
const dialogSrc = readFileSync(path.join(uiDir, 'dialog.tsx'), 'utf8');
const alertDialogSrc = readFileSync(path.join(uiDir, 'alert-dialog.tsx'), 'utf8');
const sheetSrc = readFileSync(path.join(uiDir, 'sheet.tsx'), 'utf8');
const popoverSrc = readFileSync(path.join(uiDir, 'popover.tsx'), 'utf8');
const inputWithDropdownSrc = readFileSync(path.join(uiDir, 'input-with-dropdown.tsx'), 'utf8');
const modelSelectDropdownSrc = readFileSync(path.join(uiDir, 'model-select-dropdown.tsx'), 'utf8');
const viteConfigSrc = readFileSync(path.resolve(uiDir, '../../../vite.config.ts'), 'utf8');

describe('createNestedPopoverTracker', () => {
  it('tracks nested popover mounts and ignores duplicate release calls', () => {
    const tracker = createNestedPopoverTracker();
    expect(tracker.hasOpen()).toBe(false);

    const releaseA = tracker.register();
    const releaseB = tracker.register();
    expect(tracker.hasOpen()).toBe(true);

    releaseA();
    releaseA();
    expect(tracker.hasOpen()).toBe(true);

    releaseB();
    expect(tracker.hasOpen()).toBe(false);
  });
});

describe('modal overlay and Popover layering invariants', () => {
  it('provides ModalOverlayProvider from Dialog, AlertDialog, and Sheet contents', () => {
    expect(dialogSrc).toContain('ModalOverlayProvider');
    expect(alertDialogSrc).toContain('ModalOverlayProvider');
    expect(sheetSrc).toContain('ModalOverlayProvider');
  });

  it('guards Dialog and Sheet outside-dismiss handlers while a nested Popover is open', () => {
    expect(dialogSrc).toContain('hasOpenNestedPopover');
    expect(sheetSrc).toContain('hasOpenNestedPopover');
  });

  it('avoids inline ref callbacks on Dialog, AlertDialog, and Sheet overlays/contents', () => {
    for (const src of [dialogSrc, alertDialogSrc, sheetSrc]) {
      expect(src).not.toMatch(/ref=\{\(node\)\s*=>/);
    }
  });

  it('keeps PopoverContent interactive, stacked above Dialog (z-50), and wheel-scrollable', () => {
    expect(popoverSrc).toContain('pointer-events-auto');
    expect(popoverSrc).toContain('z-[55]');
    expect(popoverSrc).toContain('NestedPopoverRegistration');
    expect(popoverSrc).toContain('onWheel');
  });

  it('prevents mousedown focus loss on dropdown options before click fires', () => {
    expect(inputWithDropdownSrc).toContain('onMouseDown');
    expect(modelSelectDropdownSrc).toContain('onMouseDown');
  });

  it('pre-bundles shared Radix overlay primitives together in vite.config.ts', () => {
    expect(viteConfigSrc).toContain('optimizeDeps');
    expect(viteConfigSrc).toContain('@radix-ui/react-dialog');
    expect(viteConfigSrc).toContain('@radix-ui/react-popover');
    expect(viteConfigSrc).toContain('@radix-ui/react-alert-dialog');
    expect(viteConfigSrc).toContain('@radix-ui/react-context-menu');
  });
});
