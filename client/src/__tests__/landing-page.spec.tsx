import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { LandingPage } from '../components/LandingPage.tsx';

describe('LandingPage Component', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);

    // Mock global fetch for public blueprints API
    (global.fetch as any) = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        blueprints: [
          {
            projectId: 'test-nainitaal-pizza',
            name: 'Nainitaal Pizza Chain Mobile Ordering App',
            slug: 'nainitaal-pizza-chain-mobile-app',
            description: 'Android APK reverse engineered into modern architecture',
            sourceFormat: 'android_apk',
            findingsCount: 88,
            observedCount: 87,
            inferredCount: 1,
            featuresCount: 6,
            tasksCount: 18,
            revision: 1
          }
        ]
      })
    });
  });

  it('renders hero section with headline, status pill, and official banner', async () => {
    const onLaunch = vi.fn();
    const root = createRoot(container);

    await act(async () => {
      root.render(<LandingPage onLaunchConsole={onLaunch} isAuthenticated={false} />);
      await Promise.resolve();
    });

    expect(container.textContent).toContain('Transform Legacy Binaries into Modern Blueprint Architectures');
    expect(container.textContent).toContain('v6.9 AST Engine Ready');
    expect(container.textContent).toContain('10 Binary Formats');

    const bannerImg = container.querySelector('img[src="/reforge-banner.png"]');
    expect(bannerImg).not.toBeNull();

    await act(async () => {
      root.unmount();
    });
  });

  it('renders interactive 10-format capability explorer with badges', async () => {
    const root = createRoot(container);

    await act(async () => {
      root.render(<LandingPage onLaunchConsole={vi.fn()} />);
      await Promise.resolve();
    });

    const expectedFormats = [
      'Android APK',
      'Electron ASAR',
      'Windows PE / COFF',
      'Java JAR Archive',
      'Linux Debian',
      'macOS DMG / App',
      'ELF Binary',
      'JavaScript Bundle',
      'ZIP Source Bundle',
      'TAR POSIX Archive'
    ];

    for (const fmt of expectedFormats) {
      expect(container.textContent).toContain(fmt);
    }

    await act(async () => {
      root.unmount();
    });
  });

  it('renders the 4 core architectural pillars', async () => {
    const root = createRoot(container);

    await act(async () => {
      root.render(<LandingPage onLaunchConsole={vi.fn()} />);
      await Promise.resolve();
    });

    expect(container.textContent).toContain('Deterministic AST Engine');
    expect(container.textContent).toContain('Strict Epistemic Rigor');
    expect(container.textContent).toContain('Universal AI Provider');
    expect(container.textContent).toContain('Autonomous Agent Handoff');

    await act(async () => {
      root.unmount();
    });
  });

  it('renders public community showcase feed with project cards', async () => {
    const root = createRoot(container);

    await act(async () => {
      root.render(<LandingPage onLaunchConsole={vi.fn()} />);
      await Promise.resolve();
    });

    expect(container.textContent).toContain('Explore Community Published Blueprints');
    expect(container.textContent).toContain('Nainitaal Pizza Chain');
    expect(container.textContent).toContain('Read Docs');
    expect(container.textContent).toContain('Download ZIP');

    await act(async () => {
      root.unmount();
    });
  });

  it('invokes onLaunchConsole callback when launch workspace CTA is clicked', async () => {
    const onLaunch = vi.fn();
    const root = createRoot(container);

    await act(async () => {
      root.render(<LandingPage onLaunchConsole={onLaunch} />);
      await Promise.resolve();
    });

    const launchBtns = Array.from(container.querySelectorAll('button')).filter((b) =>
      b.textContent?.includes('Launch Workspace')
    );
    expect(launchBtns.length).toBeGreaterThan(0);

    await act(async () => {
      launchBtns[0].click();
      await Promise.resolve();
    });

    expect(onLaunch).toHaveBeenCalledTimes(1);

    await act(async () => {
      root.unmount();
    });
  });
});
