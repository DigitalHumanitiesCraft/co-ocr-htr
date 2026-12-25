import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { appState } from '../js/state.js';
import { storage } from '../js/services/storage.js';
import { ExportService } from '../js/services/export.js';

vi.mock('../js/components/dialogs.js', () => ({ dialogManager: { showToast: vi.fn() } }));

import { uploadManager } from '../js/components/upload.js';

describe('isImageFile', () => {
  it('should reject TIFF and accept browser-decodable formats', () => {
    expect(uploadManager.isImageFile(new File([''], 'scan.tif', { type: 'image/tiff' }))).toBe(false);
    expect(uploadManager.isImageFile(new File([''], 'scan.tiff', { type: '' }))).toBe(false);
    expect(uploadManager.isImageFile(new File([''], 'scan.png', { type: 'image/png' }))).toBe(true);
    expect(uploadManager.isImageFile(new File([''], 'scan.webp', { type: 'image/webp' }))).toBe(true);
  });
});

it('creates a project for standalone PAGE uploads and retains the source image metadata on reload', async () => {
  storage.saveSettings({ autoSave: false });
  await uploadManager.handleFile(new File(['<PcGts/>'], 'empty.xml'));
  expect(appState.data.project.id).toBeNull();

  const source = readFileSync('samples/example/ledger.xml', 'utf8');
  await uploadManager.handleFile(new File([source], 'ledger.xml'));
  const id = appState.data.project.id;
  expect(id).toBeTruthy();
  const corrected = appState.data.transcription.raw.replace('SEFD', 'SEED');
  appState.setTranscriptionRaw(corrected, { syncSegments: true });
  await appState.saveSessionNow();
  appState.setDocument(new File([], 'another.jpg'), '');
  expect(await appState.restoreSession(id)).toBe(true);
  const output = new ExportService().export('xml').content;
  expect(output).toContain('<Page imageFilename="ledger.png" imageWidth="1200" imageHeight="940">');
  expect(output).toContain('<Unicode>SEED LEDGER</Unicode>');
});
