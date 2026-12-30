import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import {
  choicesOf,
  MUTATION_NAMES,
  mutate,
  rulesOf,
  sampleByType,
} from '../tools/compare/mutations';
import { gzipSync, zipSync } from 'fflate';
import { costTable, median, summarise } from '../tools/compare/cost';
import {
  CORPORA,
  packageExamples,
  spreadByType,
  syntheaResources,
  untar,
} from '../tools/compare/corpora';
import { nestedPaths, pairNames } from '../tools/compare/names';
import { PACKAGES, RELEASES } from '../tools/compare/packages';
import {
  adoptionTable,
  Comparison,
  corpusTable,
  differences,
  kindTable,
  markdownTable,
  measurements,
  packageReport,
  percent,
  strictness,
  STRICTNESS_RELEASES,
  strictnessTable,
  supported,
  unsupported,
  unsupportedStrictness,
} from '../tools/compare/report';

const root = join(__dirname, '..');

const perRelease = <K extends string, V>(
  names: readonly K[],
  value: (name: K) => V,
): Record<K, V> =>
  Object.fromEntries(names.map((name) => [name, value(name)])) as Record<K, V>;

describe('comparison report', () => {
  it('measures nothing for a release the package has no types for', () => {
    expect(unsupported(1578)).toEqual({
      supported: false,
      examples: 1578,
      passed: null,
      failed: null,
      passRate: null,
      rejections: {},
      excessPropertyInContainedOrEntry: null,
    });
    expect(unsupportedStrictness(40, 9)).toEqual({
      supported: false,
      mutants: 40,
      rejected: null,
      rejectionRate: null,
      kindsFullyRejected: null,
      kinds: 9,
      byMutation: {},
    });
  });

  it('rounds pass rates to one decimal', () => {
    expect(percent(2711, 2911)).toBe(93.1);
    expect(percent(0, 0)).toBe(0);
    expect(supported(2911, 200, { 'missing-required': 198 }, 3)).toMatchObject({
      passed: 2711,
      failed: 200,
      passRate: 93.1,
      excessPropertyInContainedOrEntry: 3,
    });
  });

  it('counts rejected invalid resources per kind of change', () => {
    expect(
      strictness([
        { mutation: 'invalid-code', rejected: true },
        { mutation: 'invalid-code', rejected: false },
        { mutation: 'unknown-property', rejected: true },
      ]),
    ).toEqual({
      supported: true,
      mutants: 3,
      rejected: 2,
      rejectionRate: 66.7,
      kindsFullyRejected: 1,
      kinds: 2,
      byMutation: {
        'unknown-property': { mutants: 1, rejected: 1 },
        'invalid-code': { mutants: 2, rejected: 1 },
      },
    });
  });

  it('marks an unsupported release in the tables as not measured', () => {
    const some = strictness([
      { mutation: 'invalid-code', rejected: true },
      { mutation: 'invalid-code', rejected: false },
      { mutation: 'unknown-property', rejected: true },
      { mutation: 'unknown-property', rejected: true },
    ]);
    const comparison = {
      examples: perRelease(RELEASES, () => 100),
      packages: [
        packageReport(
          PACKAGES[0],
          '1.0.0',
          perRelease(RELEASES, (release) =>
            release === 'DSTU2' ? unsupported(100) : supported(100, 10, {}),
          ),
          perRelease(STRICTNESS_RELEASES, (release) =>
            release === 'STU3' ? unsupportedStrictness(4, 2) : some,
          ),
          { weeklyDownloads: 1234567, firstPublished: '2026-11-01' },
          'abc1234',
        ),
      ],
    } as Comparison;

    expect(markdownTable(comparison).split('\n')[2]).toBe(
      '| `health-types` 1.0.0 | n/a (no types) | 90.0% | 90.0% | 90.0% | 90.0% |',
    );
    expect(strictnessTable(comparison).split('\n')).toEqual([
      '| Package | STU3 (4) | R4 (4) | R4B (4) | R5 (4) |',
      '|---|---|---|---|---|',
      '| `health-types` 1.0.0 | n/a (no types) | 1 of 2 kinds | 1 of 2 kinds | 1 of 2 kinds |',
    ]);
    expect(kindTable(comparison, 'R4').split('\n')).toEqual([
      '| Change | `health-types` 1.0.0 |',
      '|---|---|',
      '| `unknown-property` | 2 of 2 |',
      '| `invalid-code` | 1 of 2 |',
    ]);
    expect(adoptionTable(comparison).split('\n')[2]).toBe(
      '| `health-types` | 1,234,567 | 2026-11-01 |',
    );
    expect(comparison.packages[0]).toMatchObject({
      source: 'workspace',
      commit: 'abc1234',
    });
  });

  it('lists where a re-run differs from the recorded result', () => {
    expect(
      differences({ a: { b: 1, c: [1, 2] } }, { a: { b: 1, c: [1, 2] } }),
    ).toEqual([]);
    expect(
      differences({ a: { b: 1, c: [1, 2] } }, { a: { b: 2, c: [1, 2, 3] } }),
    ).toEqual(['a.b: recorded 1, now 2', 'a.c.2: recorded undefined, now 3']);
  });

  it('does not hold a re-run to the date, npm figures or workspace label', () => {
    const report = (version: string, downloads: number, commit: string) =>
      ({
        measured: commit,
        packages: [
          {
            name: 'health-types',
            version,
            source: 'workspace',
            commit,
            adoption: { weeklyDownloads: downloads, firstPublished: null },
            releases: { R4: { passed: 1 } },
          },
          { name: 'other', version, source: 'npm', releases: {} },
        ],
      } as unknown as Comparison);
    const clean = (comparison: Comparison) =>
      JSON.parse(JSON.stringify(measurements(comparison)));

    expect(
      differences(
        clean(report('1.0.0', 1, 'a')),
        clean(report('1.0.0', 9, 'b')),
      ),
    ).toEqual([]);
    expect(
      differences(
        clean(report('1.0.0', 1, 'a')),
        clean(report('1.0.1', 1, 'a')),
      ),
    ).toEqual(['packages.1.version: recorded "1.0.0", now "1.0.1"']);
  });

  it('pins every compared package to an exact version', () => {
    PACKAGES.forEach(({ version }) =>
      expect(version).toMatch(/^(workspace|\d+\.\d+\.\d+)$/),
    );
  });
});

describe('invalid resources', () => {
  const rules = rulesOf({
    name: 'Thing',
    kind: 'resource',
    abstract: false,
    elements: [
      { path: 'Thing', min: 0, max: '*', types: [] },
      { path: 'Thing.id', min: 0, max: '1', types: ['id'] },
      { path: 'Thing.contained', min: 0, max: '*', types: ['Resource'] },
      {
        path: 'Thing.status',
        min: 1,
        max: '1',
        types: ['code'],
        binding: { strength: 'required' },
      },
      { path: 'Thing.name', min: 0, max: '*', types: ['HumanName'] },
      {
        path: 'Thing.value[x]',
        min: 1,
        max: '1',
        types: ['Quantity', 'string', 'boolean'],
      },
      { path: 'Thing.name.family', min: 1, max: '1', types: ['string'] },
    ],
  });
  const definition = {
    name: 'Thing',
    kind: 'resource',
    abstract: false,
    elements: [
      {
        path: 'Thing.value[x]',
        min: 1,
        max: '1',
        types: ['Quantity', 'string', 'boolean'],
      },
      { path: 'Thing.other[x]', min: 0, max: '1', types: ['Quantity'] },
      { path: 'Thing.part.value[x]', min: 1, max: '1', types: ['string'] },
    ],
  };
  const choices = choicesOf(definition);
  const resource = {
    resourceType: 'Thing',
    status: 'active',
    name: [{ family: 'A' }, { family: 'B' }],
    valueQuantity: { value: 1 },
  };

  it('reads the rules of top-level elements only', () => {
    expect(rules.map(({ name }) => name)).toEqual([
      'id',
      'contained',
      'status',
      'name',
    ]);
    expect(rules[2]).toEqual({
      name: 'status',
      required: true,
      repeats: false,
      requiredCode: true,
    });
  });

  it('makes one invalid copy per mutation that applies', () => {
    const mutants = mutate(resource, rules, choices);
    const of = (mutation: string) =>
      mutants.find((mutant) => mutant.mutation === mutation)?.resource;

    expect(mutants.map(({ mutation }) => mutation)).toEqual(MUTATION_NAMES);
    expect(of('missing-required')).not.toHaveProperty('status');
    expect(of('invalid-code')).toHaveProperty('status', 'not-a-valid-code');
    expect(of('array-as-object')).toHaveProperty('name', { family: 'A' });
    expect(of('unknown-contained-resource')).toHaveProperty('contained', [
      { resourceType: 'NotAResource' },
    ]);
    expect(of('two-choice-values')).toMatchObject({
      valueQuantity: { value: 1 },
      valueString: 'text',
    });
    expect(of('missing-required-choice')).not.toHaveProperty('valueQuantity');
    expect(resource).toEqual({
      resourceType: 'Thing',
      status: 'active',
      name: [{ family: 'A' }, { family: 'B' }],
      valueQuantity: { value: 1 },
    });
  });

  it('reads top-level choice elements', () => {
    expect(choices).toEqual([
      {
        base: 'value',
        required: true,
        types: ['Quantity', 'string', 'boolean'],
      },
      { base: 'other', required: false, types: ['Quantity'] },
    ]);
  });

  it('skips a mutation the resource has no element for', () => {
    expect(
      mutate({ resourceType: 'Thing' }, [rules[0]]).map(
        ({ mutation }) => mutation,
      ),
    ).toEqual(['unknown-property', 'wrong-primitive-type']);
  });

  it('samples the first resources of each type', () => {
    expect(
      sampleByType(
        ['A', 'A', 'B', 'A', 'B', 'B'].map((resourceType, id) => ({
          resourceType,
          id,
        })),
        2,
      ).map(({ id }) => id),
    ).toEqual([0, 1, 2, 4]);
  });
});

describe('clinical corpora', () => {
  const header = (name: string, size: number, type = '0'): Uint8Array => {
    const block = new Uint8Array(512);
    const put = (text: string, at: number) =>
      block.set(new TextEncoder().encode(text), at);

    put(name, 0);
    put(size.toString(8).padStart(11, '0'), 124);
    put(type, 156);

    return block;
  };
  const entry = (name: string, text: string, type = '0'): Uint8Array[] => {
    const body = new Uint8Array(Math.ceil(text.length / 512) * 512);

    body.set(new TextEncoder().encode(text));

    return [header(name, text.length, type), body];
  };
  const tar = (...blocks: Uint8Array[][]): Uint8Array => {
    const all = [...blocks.flat(), new Uint8Array(1024)];
    const out = new Uint8Array(
      all.reduce((sum, block) => sum + block.length, 0),
    );

    all.reduce((at, block) => {
      out.set(block, at);

      return at + block.length;
    }, 0);

    return out;
  };

  it('reads files out of a tar archive, with long names', () => {
    const long = `package/example/${'a'.repeat(120)}.json`;
    const files = untar(
      tar(
        entry('package/package.json', '{}'),
        entry('././@LongLink', long, 'L'),
        entry('package/example/truncated', '{"resourceType":"Patient"}'),
      ),
    );

    expect(Object.keys(files)).toEqual(['package/package.json', long]);
    expect(new TextDecoder().decode(files[long])).toBe(
      '{"resourceType":"Patient"}',
    );
  });

  it('takes the example resources of a FHIR package', () => {
    expect(
      packageExamples(
        gzipSync(
          tar(
            entry(
              'package/StructureDefinition-x.json',
              '{"resourceType":"StructureDefinition"}',
            ),
            entry(
              'package/example/b.json',
              '{"resourceType":"Patient","id":"b"}',
            ),
            entry('package/example/a.json', '{"resourceType":"Observation"}'),
            entry('package/example/notes.json', '{"about":"no resource"}'),
            entry('package/example/broken.json', '{'),
          ),
        ),
      ),
    ).toEqual([
      { resourceType: 'Observation', json: '{"resourceType":"Observation"}' },
      { resourceType: 'Patient', json: '{"resourceType":"Patient","id":"b"}' },
    ]);
  });

  it('takes resources out of the first Synthea patient records', () => {
    const record = (...types: string[]) =>
      new TextEncoder().encode(
        JSON.stringify({
          resourceType: 'Bundle',
          entry: types.map((resourceType) => ({ resource: { resourceType } })),
        }),
      );

    expect(
      syntheaResources(
        zipSync({
          'fhir/Zed.json': record('Patient', 'Encounter'),
          'fhir/Amy.json': record('Patient', 'Condition'),
          'fhir/hospitalInformation1.json': record('Organization'),
          'other/skip.json': record('Device'),
        }),
      ).map(({ resourceType }) => resourceType),
    ).toEqual(['Condition', 'Encounter', 'Patient', 'Patient']);
  });

  it('refuses a tar archive it cannot read correctly', () => {
    expect(() => untar(tar(entry('PaxHeader/a', 'path=b', 'x')))).toThrow(
      /pax/,
    );
  });

  it('takes each resource type in turn from every record', () => {
    const record = (name: string, ...types: string[]) =>
      types.map((resourceType, at) => ({
        resourceType,
        json: `${name}${at}`,
      }));

    expect(
      spreadByType(
        [
          record('a', 'Claim', 'Claim', 'Claim', 'Patient'),
          record('b', 'Claim', 'Patient'),
          record('c', 'Claim'),
        ],
        4,
      ).map(({ json }) => json),
    ).toEqual(['a0', 'b0', 'c0', 'a1', 'a3', 'b1']);
  });

  it('pins every corpus by checksum', () => {
    CORPORA.forEach(({ sha256, url }) => {
      expect(sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(url).toMatch(/^https:\/\//);
    });
  });
});

describe('names from @types/fhir', () => {
  it('finds the paths of nested types', () => {
    expect(
      nestedPaths([
        {
          name: 'Claim',
          kind: 'resource',
          abstract: false,
          elements: [
            { path: 'Claim', min: 0, max: '*', types: [] },
            {
              path: 'Claim.item',
              min: 0,
              max: '*',
              types: ['BackboneElement'],
            },
            {
              path: 'Claim.item.detail',
              min: 0,
              max: '*',
              types: ['BackboneElement'],
            },
            { path: 'Claim.status', min: 1, max: '1', types: ['code'] },
          ],
        },
        {
          name: 'string',
          kind: 'primitive-type',
          abstract: false,
          elements: [
            { path: 'string.value', min: 0, max: '1', types: ['Element'] },
          ],
        },
      ]),
    ).toEqual(['Claim.item', 'Claim.item.detail']);
  });

  it('pairs names by element path, not by spelling', () => {
    const resolve = (path: string) =>
      ({
        'Claim.item': { theirs: 'ClaimItem', ours: 'Claim_Item' },
        'Claim.item.detail': {
          theirs: 'ClaimItemDetail',
          ours: 'Claim_Detail',
        },
        'Claim.gone': { theirs: 'ClaimGone' },
      }[path] ?? {});

    expect(
      pairNames(
        [
          'Claim',
          'ClaimItem',
          'ClaimItemDetail',
          'ClaimGone',
          'FhirResource',
          'BackboneElement',
        ],
        ['Claim', 'Claim_Item', 'Claim_Detail', 'ResourceList', 'Extra'],
        ['Claim.item', 'Claim.item.detail', 'Claim.gone'],
        resolve,
      ),
    ).toEqual({
      renamed: {
        ClaimItem: 'Claim_Item',
        ClaimItemDetail: 'Claim_Detail',
        FhirResource: 'ResourceList',
      },
      same: 1,
      onlyThere: {
        ClaimGone: '',
        BackboneElement: expect.stringContaining('base type'),
      },
      onlyHere: ['Extra'],
    });
  });

  it('has a generated map in which every name of this package is paired', () => {
    const map = JSON.parse(
      readFileSync(
        join(root, 'docs', 'migrating-from-types-fhir.json'),
        'utf-8',
      ),
    );

    expect(map.from).toBe(
      `@types/fhir ${
        PACKAGES.find(({ name }) => name === '@types/fhir')?.version
      }`,
    );
    STRICTNESS_RELEASES.forEach((release) => {
      expect(map.releases[release].onlyHere).toEqual([]);
      Object.values(map.releases[release].onlyThere).forEach((note) =>
        expect(note).not.toBe(''),
      );
      expect(map.releases[release].renamed).toMatchObject({
        FhirResource: 'ResourceList',
        PatientContact: 'Patient_Contact',
      });
    });
  });
});

describe('compile cost', () => {
  it('summarises runs as a median with the fastest and slowest', () => {
    const run = (milliseconds: number, megabytes: number) => ({
      milliseconds,
      megabytes,
      files: 3,
      lines: 40,
    });

    expect(summarise([run(310.4, 90), run(250.2, 96), run(270.6, 94)])).toEqual(
      {
        milliseconds: 271,
        range: [250, 310],
        megabytes: 94,
        files: 3,
        lines: 40,
      },
    );
  });

  it('takes the median of the runs', () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it('is behind the figures the README gives', () => {
    const cost = JSON.parse(
      readFileSync(join(root, 'docs', 'compile-cost.json'), 'utf-8'),
    );
    const over = (name: string): number =>
      cost.packages.find((pkg: { name: string }) => pkg.name === name)
        .scenarios['one-resource'].milliseconds -
      cost.baseline['one-resource'].milliseconds;

    expect(readFileSync(join(root, 'README.md'), 'utf-8')).toContain(
      `| Compile cost over no FHIR types, one file | ${over(
        'health-types',
      )} ms | ${over('@types/fhir')} ms | ${over('@medplum/fhirtypes')} ms |`,
    );
  });

  it('is the cost table the comparison shows', () => {
    expect(
      readFileSync(join(root, 'docs', 'comparison.md'), 'utf-8'),
    ).toContain(
      costTable(
        JSON.parse(
          readFileSync(join(root, 'docs', 'compile-cost.json'), 'utf-8'),
        ),
      ),
    );
  });
});

const dataFile = join(root, 'docs', 'comparison.json');

describe.skipIf(!existsSync(dataFile))('docs/comparison.json', () => {
  const comparison: Comparison = existsSync(dataFile)
    ? JSON.parse(readFileSync(dataFile, 'utf-8'))
    : ({} as Comparison);

  it('has a result for every package and release', () => {
    expect(comparison.packages.map(({ name }) => name)).toEqual(
      PACKAGES.map(({ name }) => name),
    );
    comparison.packages.forEach((report) =>
      RELEASES.forEach((release) => {
        const result = report.releases[release];

        expect(result.examples).toBe(comparison.examples[release]);
        expect(result.supported).toBe(
          PACKAGES.find(({ name }) => name === report.name)?.modules[
            release
          ] !== undefined,
        );

        if (result.passed === null || result.failed === null) {
          expect(result).toEqual(unsupported(result.examples));
        } else {
          expect(result.passed + result.failed).toBe(result.examples);
          expect(result.passRate).toBe(percent(result.passed, result.examples));
          expect(result.excessPropertyInContainedOrEntry).toBeLessThanOrEqual(
            result.rejections['excess-property'] ?? 0,
          );
        }
      }),
    );
  });

  it('was measured against the pinned versions', () => {
    PACKAGES.filter(({ version }) => version !== 'workspace').forEach(
      ({ name, version }) =>
        expect(
          comparison.packages.find((report) => report.name === name)?.version,
        ).toBe(version),
    );
  });

  it('has a strictness result for every package and release', () => {
    comparison.packages.forEach((report) =>
      STRICTNESS_RELEASES.forEach((release) => {
        const result = report.strictness[release];

        expect(result.mutants).toBe(
          comparison.packages[0].strictness[release].mutants,
        );

        if (result.rejected === null) {
          expect(result).toEqual(
            unsupportedStrictness(result.mutants, result.kinds),
          );
        } else {
          expect(result.rejectionRate).toBe(
            percent(result.rejected, result.mutants),
          );
          expect(result.kindsFullyRejected).toBe(
            Object.values(result.byMutation).filter(
              (kind) => kind.rejected === kind.mutants,
            ).length,
          );
        }
      }),
    );
  });

  it('has both measures for every corpus and package', () => {
    expect(
      comparison.corpora.map(({ name, sha256 }) => [name, sha256]),
    ).toEqual(CORPORA.map(({ name, sha256 }) => [name, sha256]));
    comparison.corpora.forEach((corpus) => {
      expect(corpus.packages.map(({ name }) => name)).toEqual(
        PACKAGES.map(({ name }) => name),
      );
      corpus.packages.forEach(({ accepted, strictness: strict }) => {
        expect(accepted.examples).toBe(corpus.resources);
        expect(accepted.passRate).toBe(
          percent(accepted.passed as number, corpus.resources),
        );
        expect(strict.rejectionRate).toBe(
          percent(strict.rejected as number, strict.mutants),
        );
      });
    });
  });

  it('explains every rejection reason and mutation it counts', () => {
    comparison.packages.forEach((report) => {
      RELEASES.forEach((release) =>
        Object.keys(report.releases[release].rejections).forEach((reason) =>
          expect(comparison.rejectionReasons).toHaveProperty(reason),
        ),
      );
      STRICTNESS_RELEASES.forEach((release) =>
        Object.keys(report.strictness[release].byMutation).forEach((mutation) =>
          expect(comparison.mutations).toHaveProperty(mutation),
        ),
      );
    });
  });

  it('is the adoption table the README shows', () => {
    expect(readFileSync(join(root, 'README.md'), 'utf-8')).toContain(
      adoptionTable(comparison),
    );
  });

  it('is the tables the comparison shows', () => {
    const readme = readFileSync(join(root, 'docs', 'comparison.md'), 'utf-8');

    expect(readme).toContain(markdownTable(comparison));
    expect(readme).toContain(strictnessTable(comparison));
    expect(readme).toContain(kindTable(comparison, 'R4'));
    expect(readme).toContain(adoptionTable(comparison));
    expect(readme).toContain(corpusTable(comparison));
    expect(readme).toContain(`Measured on ${comparison.measured}`);
  });
});
