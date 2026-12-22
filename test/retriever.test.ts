import { existsSync, readdirSync, readFileSync, rmSync } from 'fs';
import { join } from 'path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  extractDefinitions,
  withinSizeLimit,
} from '../tools/retriever/archive';
import { definitionsUrl, FHIR_VERSIONS } from '../tools/retriever/constants';
import {
  download,
  FetchLike,
  retrieveFHIRSchemas,
} from '../tools/retriever/fetcher';
import { makeTempDir, removeTempDir } from './helpers/tempDir';

const text = (value: string): Uint8Array => strToU8(value);

const KEPT = {
  'profiles-resources.json': text('{"resources":true}'),
  'profiles-types.json': text('{"types":true}'),
  'valuesets.json': text('{"valuesets":true}'),
};

/** `prefix` is '' for R5-style archives and 'definitions.json/' for R4B-style. */
const buildZip = (
  prefix = '',
  schema: Record<string, Uint8Array> = {
    'fhir.schema.json': text('{"definitions":{}}'),
  },
): Uint8Array =>
  zipSync({
    ...Object.fromEntries(
      Object.entries(KEPT).map(([name, bytes]) => [`${prefix}${name}`, bytes]),
    ),
    [`${prefix}conceptmaps.json`]: text('{"ignored":true}'),
    [`${prefix}fhir.schema.json.zip`]: zipSync(schema),
  });

const respond = (bytes: Uint8Array): ReturnType<FetchLike> =>
  Promise.resolve({
    ok: true,
    status: 200,
    statusText: 'OK',
    arrayBuffer: () =>
      Promise.resolve(
        bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength,
        ) as ArrayBuffer,
      ),
  });

describe('definitionsUrl', () => {
  it.each(FHIR_VERSIONS)('points at hl7.org for %s', (version: string) => {
    expect(definitionsUrl(version as (typeof FHIR_VERSIONS)[number])).toBe(
      `https://hl7.org/fhir/${version}/definitions.json.zip`,
    );
  });
});

describe('extractDefinitions', () => {
  it.each(['', 'definitions.json/'])(
    'finds the files whether the layout prefix is "%s" or not',
    (prefix: string) => {
      const { files, schemaFiles } = extractDefinitions(buildZip(prefix));

      expect(Object.keys(files).sort()).toEqual(Object.keys(KEPT).sort());
      expect(Object.keys(schemaFiles)).toEqual(['fhir.schema.json']);
    },
  );

  it('keeps every per-resource file for STU3-style schema archives', () => {
    const { schemaFiles } = extractDefinitions(
      buildZip('', {
        'Patient.schema.json': text('{}'),
        'Account.schema.json': text('{}'),
      }),
    );

    expect(Object.keys(schemaFiles).sort()).toEqual([
      'Account.schema.json',
      'Patient.schema.json',
    ]);
  });

  it('does not pick up files that are not on the kept list', () => {
    expect(Object.keys(extractDefinitions(buildZip()).files)).not.toContain(
      'conceptmaps.json',
    );
  });

  it('keeps an optional file only when the archive has it', () => {
    const zip = zipSync({
      ...KEPT,
      'v3-codesystems.json': text('{"v3":true}'),
      'fhir.schema.json.zip': zipSync({ 'fhir.schema.json': text('{}') }),
    });

    expect(
      strFromU8(extractDefinitions(zip).files['v3-codesystems.json']),
    ).toBe('{"v3":true}');
    expect(Object.keys(extractDefinitions(buildZip()).files)).not.toContain(
      'v3-codesystems.json',
    );
  });

  it('fails when the schema archive is missing', () => {
    expect(() =>
      extractDefinitions(zipSync({ 'valuesets.json': text('{}') })),
    ).toThrow('Archive does not contain fhir.schema.json.zip');
  });

  it('names the kept files that are missing', () => {
    const zip = zipSync({
      'profiles-resources.json': text('{}'),
      'fhir.schema.json.zip': zipSync({ 'fhir.schema.json': text('{}') }),
    });

    expect(() => extractDefinitions(zip)).toThrow(
      'Archive is missing: profiles-types.json, valuesets.json',
    );
  });

  it('refuses entries that would escape the target directory', () => {
    expect(() =>
      extractDefinitions(buildZip('', { '../evil.json': text('{}') })),
    ).toThrow('Refusing unsafe path in archive: "../evil.json"');
  });

  it('refuses Windows-style and absolute paths too', () => {
    ['..\\evil.json', '/etc/evil.json'].forEach((path: string) =>
      expect(() =>
        extractDefinitions(buildZip('', { [path]: text('{}') })),
      ).toThrow('Refusing unsafe path in archive'),
    );
  });

  it('rejects an empty schema archive', () => {
    expect(() => extractDefinitions(buildZip('', {}))).toThrow(
      'fhir.schema.json.zip is empty',
    );
  });
});

describe('retrieveFHIRSchemas', () => {
  const dirs: string[] = [];
  const tempDataDir = (): string => {
    const dir = makeTempDir({});
    dirs.push(dir);

    return dir;
  };

  afterEach(() => dirs.splice(0).forEach(removeTempDir));

  it('stores the schema and kept files for each requested version', async () => {
    const dataDir = tempDataDir();
    const fetchImpl = vi.fn((url: string) =>
      respond(buildZip(url.includes('R4B') ? 'definitions.json/' : '')),
    );

    const results = await retrieveFHIRSchemas({
      versions: ['R4B', 'R5'],
      dataDir,
      fetchImpl,
    });

    expect(results.map((result) => result.skipped)).toEqual([false, false]);
    expect(fetchImpl.mock.calls.map(([url]) => url).sort()).toEqual([
      definitionsUrl('R4B'),
      definitionsUrl('R5'),
    ]);

    ['R4B', 'R5'].forEach((version: string) => {
      expect(
        readFileSync(join(dataDir, version, 'valuesets.json'), 'utf-8'),
      ).toBe('{"valuesets":true}');
      expect(
        existsSync(
          join(dataDir, version, 'fhir.schema.json', 'fhir.schema.json'),
        ),
      ).toBe(true);
    });
  });

  it('skips a version that is already present, and downloads again with force', async () => {
    const dataDir = tempDataDir();
    const fetchImpl = vi.fn(() => respond(buildZip()));

    await retrieveFHIRSchemas({ versions: ['R4'], dataDir, fetchImpl });
    const second = await retrieveFHIRSchemas({
      versions: ['R4'],
      dataDir,
      fetchImpl,
    });

    expect(second[0].skipped).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    const forced = await retrieveFHIRSchemas({
      versions: ['R4'],
      dataDir,
      fetchImpl,
      force: true,
    });

    expect(forced[0].skipped).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('downloads again when a previous run left the version incomplete', async () => {
    const dataDir = tempDataDir();
    const fetchImpl = vi.fn(() => respond(buildZip()));

    await retrieveFHIRSchemas({ versions: ['R4'], dataDir, fetchImpl });
    rmSync(join(dataDir, 'R4', 'valuesets.json'));
    await retrieveFHIRSchemas({ versions: ['R4'], dataDir, fetchImpl });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(existsSync(join(dataDir, 'R4', 'valuesets.json'))).toBe(true);
  });

  it('reports the URL and status of a failed download and leaves nothing behind', async () => {
    const dataDir = tempDataDir();
    const fetchImpl: FetchLike = () =>
      Promise.resolve({
        ok: false,
        status: 404,
        statusText: 'Not Found',
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
      });

    await expect(
      retrieveFHIRSchemas({ versions: ['R5'], dataDir, fetchImpl }),
    ).rejects.toThrow(
      `Failed to download ${definitionsUrl('R5')}: HTTP 404 Not Found`,
    );
    expect(readdirSync(dataDir)).toEqual([]);
  });

  it('reports the URL when the network is unreachable', async () => {
    const fetchImpl: FetchLike = () => Promise.reject(new Error('ENOTFOUND'));

    await expect(
      retrieveFHIRSchemas({
        versions: ['R4'],
        dataDir: tempDataDir(),
        fetchImpl,
      }),
    ).rejects.toThrow(`Could not reach ${definitionsUrl('R4')}: ENOTFOUND`);
  });

  it('leaves no partial directory when the archive is malformed', async () => {
    const dataDir = tempDataDir();
    const fetchImpl = () => respond(zipSync({ 'valuesets.json': text('{}') }));

    await expect(
      retrieveFHIRSchemas({ versions: ['R4'], dataDir, fetchImpl }),
    ).rejects.toThrow('Archive does not contain fhir.schema.json.zip');
    expect(readdirSync(dataDir)).toEqual([]);
  });

  it('reports progress through the log callback', async () => {
    const messages: string[] = [];

    await retrieveFHIRSchemas({
      versions: ['R4'],
      dataDir: tempDataDir(),
      fetchImpl: () => respond(buildZip()),
      log: (message: string) => messages.push(message),
    });

    expect(messages[0]).toContain(definitionsUrl('R4'));
    expect(messages[messages.length - 1]).toContain('stored in');
  });
});

describe('withinSizeLimit', () => {
  const entry = (name: string, originalSize: number) => ({
    name,
    originalSize,
    size: originalSize,
    compression: 8,
  });

  /** A one-file archive whose headers claim it expands to `declared` bytes. */
  const forged = (level: 0 | 6, declared: number): Uint8Array => {
    const zip = Buffer.from(
      zipSync({ 'a.json': text('x'.repeat(500)) }, { level }),
    );
    const central = zip.indexOf(Buffer.from([0x50, 0x4b, 1, 2]));

    zip.writeUInt32LE(declared, 22);
    zip.writeUInt32LE(declared, central + 24);

    return zip;
  };

  it('refuses a stored entry that declares a size other than its own', () => {
    expect(() =>
      unzipSync(forged(0, 10), { filter: withinSizeLimit(undefined, 100) }),
    ).toThrow(/stored entry "a.json"/);
  });

  it('counts the compressed size when it is larger than the declared one', () => {
    expect(() =>
      unzipSync(forged(6, 1), { filter: withinSizeLimit(undefined, 5) }),
    ).toThrow(/expands past 5 bytes/);
  });

  it('keeps entries while the declared sizes stay within the limit', () => {
    const filter = withinSizeLimit(undefined, 10);

    expect(filter(entry('a', 4))).toBe(true);
    expect(filter(entry('b', 6))).toBe(true);
  });

  it('refuses an archive whose declared sizes pass the limit', () => {
    const filter = withinSizeLimit(undefined, 10);

    filter(entry('a', 6));

    expect(() => filter(entry('b', 5))).toThrow(/expands past 10 bytes/);
  });

  it('does not count entries the accept filter drops', () => {
    const filter = withinSizeLimit(
      (name: string) => name.endsWith('.json'),
      10,
    );

    expect(filter(entry('huge.bin', 1000))).toBe(false);
    expect(filter(entry('a.json', 10))).toBe(true);
  });

  it('applies to a real archive via unzipSync', () => {
    const zip = zipSync({ 'a.json': text('x'.repeat(50)) });

    expect(() =>
      unzipSync(zip, { filter: withinSizeLimit(undefined, 10) }),
    ).toThrow(/expands past/);
    expect(
      Object.keys(unzipSync(zip, { filter: withinSizeLimit(undefined, 50) })),
    ).toEqual(['a.json']);
  });
});

describe('download size cap', () => {
  const chunked =
    (chunks: Uint8Array[], cancel = vi.fn(), close = true): FetchLike =>
    () =>
      Promise.resolve({
        ok: true,
        status: 200,
        statusText: 'OK',
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            chunks.forEach((chunk: Uint8Array) => controller.enqueue(chunk));
            if (close) controller.close();
          },
          cancel,
        }),
        arrayBuffer: () => Promise.reject(new Error('should stream')),
      });

  it('returns a body within the limit, joining streamed chunks', async () => {
    const bytes = await download(
      'https://x/a.zip',
      chunked([new Uint8Array([1, 2]), new Uint8Array([3])]),
      3,
    );

    expect(Array.from(bytes)).toEqual([1, 2, 3]);
  });

  it('refuses a declared Content-Length over the limit without reading the body', async () => {
    const arrayBuffer = vi.fn();
    const fetchImpl: FetchLike = () =>
      Promise.resolve({
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: { get: () => '11' },
        arrayBuffer,
      });

    await expect(download('https://x/a.zip', fetchImpl, 10)).rejects.toThrow(
      /exceeds 10 bytes/,
    );
    expect(arrayBuffer).not.toHaveBeenCalled();
  });

  it('abandons a stream once it passes the limit', async () => {
    const cancel = vi.fn();
    const fetchImpl = chunked(
      [new Uint8Array(6), new Uint8Array(6)],
      cancel,
      false,
    );

    await expect(download('https://x/a.zip', fetchImpl, 10)).rejects.toThrow(
      /exceeds 10 bytes/,
    );
    expect(cancel).toHaveBeenCalled();
  });

  it('checks the length of a body that cannot be streamed', async () => {
    await expect(
      download('https://x/a.zip', () => respond(new Uint8Array(11)), 10),
    ).rejects.toThrow(/exceeds 10 bytes/);
    await expect(
      download('https://x/a.zip', () => respond(new Uint8Array(10)), 10),
    ).resolves.toHaveLength(10);
  });
});
