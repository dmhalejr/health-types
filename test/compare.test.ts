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
import { PACKAGES, RELEASES } from '../tools/compare/packages';
import {
  adoptionTable,
  Comparison,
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
      '| `health-types` 1.0.0 | n/a (no types) | 1 of 2 kinds, 75.0% | 1 of 2 kinds, 75.0% | 1 of 2 kinds, 75.0% |',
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

  it('is the tables the README shows', () => {
    const readme = readFileSync(join(root, 'README.md'), 'utf-8');

    expect(readme).toContain(markdownTable(comparison));
    expect(readme).toContain(strictnessTable(comparison));
    expect(readme).toContain(kindTable(comparison, 'R4'));
    expect(readme).toContain(adoptionTable(comparison));
    expect(readme).toContain(`Measured on ${comparison.measured}`);
  });
});
