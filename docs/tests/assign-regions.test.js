import { it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PageXMLParser } from '../js/services/parsers/page-xml.js';

it('assigns a new line locally and refuses stale assignments or overwrites', () => {
    const dir = mkdtempSync(join(tmpdir(), 'coocr-layout-'));
    const source = '../data/ocr-examples/1617-wecker-antidotiarum-001-150_pdf/page/0010_p010.xml';
    const text = join(dir, 'corrected.txt');
    const changes = join(dir, 'assignments.json');
    const target = join(dir, 'result.xml');
    const parser = new PageXMLParser();
    const original = parser.parse(readFileSync(source, 'utf8'));
    const lines = original.segments.map(segment => segment.text);
    lines.splice(1, 0, '[neu]');
    writeFileSync(text, lines.join('\r\n') + '\r\n');
    const run = expected => {
        writeFileSync(changes, JSON.stringify([{ line: 2, expected, regionId: 'r_4_1' }]));
        return spawnSync(process.execPath, ['../tools/assign-regions.mjs', source, text, changes, target]);
    };
    expect(run('other text').status).toBe(1);
    expect(existsSync(target)).toBe(false);
    expect(run('[neu]').status).toBe(0);
    const result = parser.parse(readFileSync(target, 'utf8'));
    expect(result.readingOrder).toEqual(original.readingOrder);
    expect(result.segments.find(line => line.text === '[neu]')).toMatchObject({ regionId: 'r_4_1', polygon: '' });
    expect(run('[neu]').status).toBe(1);
});
