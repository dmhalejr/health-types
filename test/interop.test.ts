import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import {
  innermost,
  InteropReport,
  interopSource,
  interopTable,
  unionMembers,
} from '../tools/compare/interop';
import { PACKAGES } from '../tools/compare/packages';

const root = join(__dirname, '..');

describe('unionMembers', () => {
  it('reads the members of the resource union from the declarations', () => {
    expect(
      unionMembers(
        'export interface Account {}\n\nexport type ResourceList =\n  | Account\n  | Patient;\n\nexport type Other =\n  | A;\n',
      ),
    ).toEqual(['Account', 'Patient']);
  });

  it('has none without the union', () => {
    expect(unionMembers('export interface Account {}\n')).toEqual([]);
  });
});

describe('interopSource', () => {
  const ours = (name: string): string => `health-types/R4/${name}`;
  const theirs = (): string => 'fhir/r4';

  it('returns our type as theirs, one function per resource', () => {
    expect(interopSource(['Patient'], ours, theirs, true)).toBe(
      [
        "import type { Patient as Ours_Patient } from 'health-types/R4/Patient';",
        "import type { Patient as Theirs_Patient } from 'fhir/r4';",
        'export const convert_Patient = (value: Ours_Patient): Theirs_Patient => value;',
      ].join('\n'),
    );
  });

  it('returns their type as ours in the other direction', () => {
    expect(interopSource(['Patient'], ours, theirs, false)).toContain(
      '(value: Theirs_Patient): Ours_Patient => value;',
    );
  });
});

describe('innermost', () => {
  it('keeps the last line of the chain and drops local paths', () => {
    expect(
      innermost(
        "Type 'A' is not assignable to type 'B'.\n  Type 'import(\"/tmp/x/node_modules/health-types/generated/R4/Meta\").Meta' is not assignable to type 'fhir4.Meta'.",
      ),
    ).toBe("Type 'Meta:Meta' is not assignable to type 'fhir4.Meta'.");
  });

  it('does not repeat a long union of codes', () => {
    const union = Array.from({ length: 40 }, (_, i) => `"code-${i}"`).join(
      ' | ',
    );

    expect(
      innermost(`Type 'string' is not assignable to type '${union}'.`),
    ).toBe("Type 'string' is not assignable to type a union of codes.");
  });
});

describe('docs/interop.json', () => {
  const report: InteropReport = JSON.parse(
    readFileSync(join(root, 'docs', 'interop.json'), 'utf-8'),
  );

  it('covers every other package for each release both have', () => {
    const own = PACKAGES.find(({ name }) => name === 'health-types');
    const expected = PACKAGES.filter(
      ({ name }) => name !== 'health-types',
    ).flatMap(({ name, modules }) =>
      Object.keys(own?.modules ?? {})
        .filter((release: string) => release in modules)
        .map((release: string) => `${name} ${release}`),
    );

    expect(
      report.results.map((result) => `${result.package} ${result.release}`),
    ).toEqual(expected);
  });

  it('counts no more assignable resources than there are', () => {
    report.results.forEach((result) => {
      expect(result.resources).toBeGreaterThan(100);
      [result.toTheirs, result.fromTheirs].forEach(({ assignable }) => {
        expect(assignable).toBeGreaterThanOrEqual(0);
        expect(assignable).toBeLessThanOrEqual(result.resources);
      });
    });
  });

  it('is the table the comparison shows, with its date', () => {
    const comparison = readFileSync(
      join(root, 'docs', 'comparison.md'),
      'utf-8',
    );

    expect(comparison).toContain(interopTable(report.results));
    expect(comparison).toContain(`measured ${report.measured} with`);
  });
});
