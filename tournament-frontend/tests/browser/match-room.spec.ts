import { test, expect, type Page } from '@playwright/test';

// Mock the remote room API only; render the real page and use real browser audio.
async function openRoom(page: Page, phase: 'waiting' | 'running' | 'paused' | 'finished' = 'waiting') {
  const people = [
    { key: 'a', name: '正方选手', role: 'member', side: 'A', position: 1, ready: false, online: true },
    { key: 'b', name: '反方选手', role: 'member', side: 'B', position: 1, ready: true, online: true },
    { key: 'j', name: '评委', role: 'judge', ready: false, online: false },
  ];
  const room = { matchId: 'testmatch000001', round: '第1轮', timerId: 'timer', timerName: '测试比赛',
    phase, prepFirst: true, index: 0, segments: [{ kind: 'speech', label: '备赛开始', text: '请双方开始备赛', duration: 6, audioUrl: '/test-voice.wav' }, { kind: 'timer', label: '备赛时间', duration: 60 }],
    remaining: 6000, remaining2: 0, activeSide: 'A', tickAt: Date.now(), pausedBy: '主席', revision: 1,
    serverNow: Date.now(), stale: false, me: 'a', canControl: false, canResume: false, people };
  const actions: string[] = [];
  // Six seconds of audible PCM, independent of external speech services.
  const wav = Buffer.alloc(44 + 16000 * 2 * 6);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
  for (let i = 0; i < 96000; i++) wav.writeInt16LE(Math.round(1000 * Math.sin(i * Math.PI * 440 / 8000)), 44 + i * 2);
  await page.route('**/test-voice.wav', route => route.fulfill({ contentType: 'audio/wav', body: wav }));
  await page.addInitScript(() => {
    const AudioClass = window.Audio;
    window.Audio = class extends AudioClass {
      constructor() { super(); (window as unknown as { roomAudio: HTMLAudioElement }).roomAudio = this; }
    };
  });
  await page.route('**/api/**', async route => {
    const op = route.request().url().split('/').pop();
    const data = route.request().postDataJSON();
    room.serverNow = Date.now();
    if (op === 'info') return route.fulfill({ json: { configured: true, round: room.round, timerName: room.timerName } });
    if (op === 'login') return route.fulfill({ json: { token: 'test-session', room } });
    if (op === 'action') {
      actions.push(data.action);
      if (data.action === 'ready') {
        people[0].ready = true;
        if (room.phase === 'waiting') { room.phase = 'running'; room.tickAt = Date.now(); }
      }
    }
    if (room.phase === 'running') {
      const elapsed = Date.now() - room.tickAt;
      room.remaining -= elapsed;
      if (room.index === 0 && room.remaining <= 0) { room.index = 1; room.remaining += 60000; }
      room.tickAt = Date.now();
    }
    return route.fulfill({ json: room });
  });
  await page.goto('/matches/testmatch000001/room');
  await page.getByLabel('个人短码').fill('testcode');
  await page.getByRole('button', { name: '进入本场比赛' }).click();
  await expect(page.getByRole('heading', { name: '测试比赛' })).toBeVisible();
  return { room, actions };
}

for (const phase of ['waiting', 'running', 'paused'] as const) {
  test(`debater can get ready after entering a ${phase} room`, async ({ page }) => {
    const { actions } = await openRoom(page, phase);
    const ready = page.getByRole('button', { name: '准备（启用比赛声音）', exact: true });
    await expect(ready).toBeVisible();
    await ready.click();
    await expect.poll(() => actions).toContain('ready');
    await expect(page.getByRole('button', { name: '关闭声音', exact: true })).toBeVisible();
    if (phase === 'paused') await expect(page.getByText('等待暂停者、主席或管理员恢复比赛')).toBeVisible();
  });
}

test('finished rooms do not offer readiness', async ({ page }) => {
  await openRoom(page, 'finished');
  await expect(page.getByRole('button', { name: '准备（启用比赛声音）', exact: true })).toHaveCount(0);
});

test('ready starts the voice, then the preparation countdown', async ({ page }) => {
  await openRoom(page);
  await page.getByRole('button', { name: '准备（启用比赛声音）', exact: true }).click();
  await expect(page.getByText('请双方开始备赛')).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const audio = (window as unknown as { roomAudio: HTMLAudioElement }).roomAudio;
    return !audio.paused && audio.currentTime > 0;
  })).toBe(true);
  await expect(page.getByText('备赛时间', { exact: true })).toBeVisible({ timeout: 12000 });
  const countdown = page.getByText(/^00:\d{2}$/);
  const before = await countdown.innerText();
  await expect(countdown).not.toHaveText(before);
  expect(await page.evaluate(() => (window as unknown as { roomAudio: HTMLAudioElement }).roomAudio.paused)).toBe(true);
});

test('paused re-entry enables audio without resuming the shared match', async ({ page }) => {
  const { room, actions } = await openRoom(page, 'paused');
  await page.getByRole('button', { name: '准备（启用比赛声音）', exact: true }).click();
  await expect.poll(() => actions).toEqual(['ready']);
  expect(await page.evaluate(() => (window as unknown as { roomAudio: HTMLAudioElement }).roomAudio.paused)).toBe(true);
  room.phase = 'running'; room.tickAt = Date.now();
  await expect.poll(() => page.evaluate(() => !(window as unknown as { roomAudio: HTMLAudioElement }).roomAudio.paused)).toBe(true);
});

test('mobile room keeps the ready control usable without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openRoom(page, 'paused');
  await page.getByRole('button', { name: '准备（启用比赛声音）', exact: true }).click();
  await expect(page.getByRole('button', { name: '关闭声音', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('losing the room connection pauses local audio', async ({ page }) => {
  await openRoom(page);
  await page.getByRole('button', { name: '准备（启用比赛声音）', exact: true }).click();
  await expect.poll(() => page.evaluate(() => !(window as unknown as { roomAudio: HTMLAudioElement }).roomAudio.paused)).toBe(true);
  await page.route('**/api/match-room/*/state', route => route.abort());
  await expect(page.getByText('连接中断', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { roomAudio: HTMLAudioElement }).roomAudio.paused)).toBe(true);
});
