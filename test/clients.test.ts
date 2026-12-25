import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import {
  CLIENT_CALLS,
  CLIENT_LIBRARIES,
  clientPackages,
  clientSource,
  clientTable,
  ClientReport,
  releaseSpecifier,
} from '../tools/compare/clients';
import type { InteropReport } from '../tools/compare/interop';

const root = join(__dirname, '..');

describe('clientSource', () => {
  const lines = clientSource('health-types/R4').split('\n');

  it('imports every client and the types of the package', () => {
    expect(lines.slice(0, CLIENT_LIBRARIES.length + 1)).toEqual([
      ...CLIENT_LIBRARIES.map(({ importLine }) => importLine),
      "import type { Bundle, Patient } from 'health-types/R4';",
    ]);
  });

  it('writes each call on one line, with the client of its library', () => {
    const calls = lines.slice(CLIENT_LIBRARIES.length + 1);

    expect(calls).toHaveLength(CLIENT_CALLS.length);
    expect(calls[0]).toBe(
      "export const call_0 = (client: Fhirclient) => (): Promise<Patient> => client.request<Patient>('Patient/1');",
    );
    expect(calls[calls.length - 1]).toContain('(client: MedplumClient) =>');
  });

  it('has a library for every call', () => {
    const names = CLIENT_LIBRARIES.map(({ name }) => name);

    CLIENT_CALLS.forEach(({ library }) => expect(names).toContain(library));
  });
});

describe('releaseSpecifier', () => {
  it('is the module of each package that exports every R4 type', () => {
    expect(clientPackages().map(releaseSpecifier)).toEqual([
      'health-types/R4',
      'fhir/r4',
      '@medplum/fhirtypes',
    ]);
  });
});

describe('clientTable', () => {
  const report: ClientReport = {
    release: 'R4',
    libraries: [{ name: 'a-client', version: '1.2.3' }],
    results: [
      {
        library: 'a-client',
        call: 'Read',
        withoutCast: { 'health-types': true, other: false },
      },
    ],
  };

  it('has a row per call and a column per package', () => {
    expect(clientTable(report)).toBe(
      [
        '| Library | Call | `health-types` | `other` |',
        '|---|---|---|---|',
        '| `a-client` 1.2.3 | Read | no cast | cast |',
      ].join('\n'),
    );
  });
});

describe('the client libraries in docs/interop.json', () => {
  const { clients }: InteropReport = JSON.parse(
    readFileSync(join(root, 'docs', 'interop.json'), 'utf-8'),
  );

  it('has every call for the pinned libraries and every R4 package', () => {
    expect(clients.libraries).toEqual(
      CLIENT_LIBRARIES.map(({ name, version }) => ({ name, version })),
    );
    expect(clients.results.map(({ library, call }) => [library, call])).toEqual(
      CLIENT_CALLS.map(({ library, call }) => [library, call]),
    );
    clients.results.forEach(({ withoutCast }) =>
      expect(Object.keys(withoutCast)).toEqual(
        clientPackages().map(({ name }) => name),
      ),
    );
  });

  it('is the table the comparison shows', () => {
    expect(
      readFileSync(join(root, 'docs', 'comparison.md'), 'utf-8'),
    ).toContain(clientTable(clients));
  });
});
