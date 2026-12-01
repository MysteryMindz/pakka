import { expect, test } from './fixtures';
import { pageAs } from './auth';
import { fakeSpeech, queueSpeech } from './fake-speech';

test('a failed server recording falls back to browser speech and the next turn skips that unavailable server', async ({ browser, baseURL }) => {
  const admin = await pageAs(browser, 'admin', baseURL!);
  await fakeSpeech(admin);
  await admin.route('**/api/languages', async route => {
    // A languages request still in flight when the page navigates or closes is disposed; it no longer matters.
    await (async () => {
      const response = await route.fetch();
      const data = await response.json();
      for (const language of data.languages) language.speech.serverStt = true;
      await route.fulfill({ response, json: data });
    })().catch(() => undefined);
  });
  await admin.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => ({ getTracks: () => [{ stop() {} }] }) });
    Object.defineProperty(window, 'AudioContext', { value: undefined });
    class Recorder {
      state = 'inactive'; mimeType = 'audio/webm';
      ondataavailable: ((event: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() { this.state = 'recording'; }
      stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['x'.repeat(2000)]) }); this.onstop?.(); }
    }
    Object.defineProperty(window, 'MediaRecorder', { value: Recorder });
  });
  let attempts = 0;
  await admin.route('**/api/stt', async route => { attempts += 1; await route.fulfill({ status: 503, json: { error: 'Speech temporarily unavailable' } }); });
  await admin.goto('/admin/poster');
  await admin.getByRole('button', { name: 'Pakka assistant', exact: true }).click();
  const assistant = admin.getByTestId('assistant');
  await assistant.getByRole('button', { name: 'Speak', exact: true }).click();
  await expect(assistant.getByRole('button', { name: /Stop/ })).toContainText('Listening');
  await queueSpeech(admin, 'Go to the accounts and audit page');
  await assistant.getByRole('button', { name: /Stop/ }).click();
  await expect(admin).toHaveURL(/\/admin$/);
  expect(attempts).toBe(1);
  await queueSpeech(admin, 'Open the entrance QR poster');
  await assistant.getByRole('button', { name: 'Speak', exact: true }).click();
  await expect(admin).toHaveURL(/\/admin\/poster$/);
  expect(attempts).toBe(1);
});

test('closing the assistant while microphone permission is pending stops the late stream without recording', async ({ browser, baseURL }) => {
  const admin = await pageAs(browser, 'admin', baseURL!);
  await admin.route('**/api/languages', async route => {
    // A languages request still in flight when the page navigates or closes is disposed; it no longer matters.
    await (async () => {
      const response = await route.fetch();
      const data = await response.json();
      for (const language of data.languages) language.speech.serverStt = true;
      await route.fulfill({ response, json: data });
    })().catch(() => undefined);
  });
  await admin.addInitScript(() => {
    const win = window as unknown as { __releaseMic: () => void; __stopped: number; __recorders: number };
    win.__stopped = 0; win.__recorders = 0;
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: () => new Promise(resolve => {
      win.__releaseMic = () => resolve({ getTracks: () => [{ stop() { win.__stopped += 1; } }] });
    }) });
    Object.defineProperty(window, 'MediaRecorder', { value: class { constructor() { win.__recorders += 1; } } });
  });
  await admin.goto('/admin');
  await admin.getByRole('button', { name: 'Pakka assistant', exact: true }).click();
  const assistant = admin.getByTestId('assistant');
  await assistant.getByRole('button', { name: 'Speak', exact: true }).click();
  await expect(assistant).toContainText('Preparing microphone');
  await assistant.getByRole('button', { name: 'Close assistant', exact: true }).click();
  await admin.evaluate(() => (window as unknown as { __releaseMic: () => void }).__releaseMic());
  await expect.poll(() => admin.evaluate(() => (window as unknown as { __stopped: number }).__stopped)).toBe(1);
  expect(await admin.evaluate(() => (window as unknown as { __recorders: number }).__recorders)).toBe(0);
});

test('one assistant mic tap recovers an immediately ended recognizer and performs the spoken navigation', async ({ browser, baseURL }) => {
  const admin = await pageAs(browser, 'admin', baseURL!);
  await fakeSpeech(admin);
  await admin.addInitScript(() => {
    const win = window as unknown as { SpeechRecognition: new () => { start(): void; onend?: (() => void) | null }; webkitSpeechRecognition: unknown; __warmup: number };
    const Original = win.SpeechRecognition;
    win.__warmup = 0;
    class WarmupRecognition extends Original {
      start() {
        win.__warmup += 1;
        if (win.__warmup === 1) { setTimeout(() => this.onend?.(), 20); return; }
        super.start();
      }
    }
    win.SpeechRecognition = WarmupRecognition;
    win.webkitSpeechRecognition = WarmupRecognition;
  });
  await admin.goto('/admin/poster');
  await admin.getByRole('button', { name: 'Pakka assistant', exact: true }).click();
  const assistant = admin.getByTestId('assistant');
  await queueSpeech(admin, 'Go to the accounts and audit page');
  await assistant.getByRole('button', { name: 'Speak', exact: true }).click();
  await expect(admin).toHaveURL(/\/admin$/);
  await expect(assistant.getByTestId('assistant-reply')).toContainText('Opening Accounts and audit');
  expect(await admin.evaluate(() => (window as unknown as { __warmup: number }).__warmup)).toBe(2);
});

test('permission denial offers typing and does not retry the recognizer', async ({ browser, baseURL }) => {
  const admin = await pageAs(browser, 'admin', baseURL!);
  await admin.addInitScript(() => {
    const win = window as unknown as { SpeechRecognition: unknown; webkitSpeechRecognition: unknown; __attempts: number };
    win.__attempts = 0;
    class DeniedRecognition {
      onerror: ((event: { error: string }) => void) | null = null;
      abort() {}
      start() { win.__attempts += 1; setTimeout(() => this.onerror?.({ error: 'not-allowed' }), 10); }
    }
    win.SpeechRecognition = DeniedRecognition; win.webkitSpeechRecognition = DeniedRecognition;
  });
  await admin.goto('/admin');
  await admin.getByRole('button', { name: 'Pakka assistant', exact: true }).click();
  const assistant = admin.getByTestId('assistant');
  await assistant.getByRole('button', { name: 'Speak', exact: true }).click();
  await expect(assistant.getByRole('alert')).toContainText('Microphone not available');
  expect(await admin.evaluate(() => (window as unknown as { __attempts: number }).__attempts)).toBe(1);
  await assistant.getByLabel('Your request').fill('Open the entrance QR poster');
  await assistant.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(admin).toHaveURL(/\/admin\/poster$/);
});
