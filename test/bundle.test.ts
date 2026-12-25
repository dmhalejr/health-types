import { existsSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import * as ts from 'typescript';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  emitBundle,
  emitBundleCompat,
  emitReexport,
} from '../tools/generator/emit';
import { generate, generateBundle, generateTypes } from '../tools/generator';
import { buildDefinitionModel, Definitions } from '../tools/generator/model';
import { schemaPath } from '../tools/generator/load';
import { sharedNames } from '../tools/generator/refs';
import { typecheckDir } from '../tools/typecheck';
import { makeTempDir, removeTempDir } from './helpers/tempDir';

const fixture = JSON.parse(
  readFileSync(join(__dirname, 'fixtures', 'r4-mini.schema.json'), 'utf-8'),
) as { definitions: Definitions };

const dirs: string[] = [];
const tmp = (): string => {
  const dir = makeTempDir({});

  dirs.push(dir);

  return dir;
};

afterAll(() => dirs.splice(0).forEach(removeTempDir));

describe('emitBundle', () => {
  const models = ['Period', 'Reference', 'Identifier'].map((name: string) =>
    buildDefinitionModel(name, fixture.definitions),
  );
  const bundle = emitBundle(models);

  it('declares every definition in one file, with no import', () => {
    expect(bundle).toContain('export interface Period {');
    expect(bundle).toContain('export interface Reference');
    expect(bundle).toContain('export interface Identifier {');
    expect(bundle).not.toMatch(/^import /m);
  });

  it('adds the helpers of the entry point when there is a resource union', () => {
    expect(bundle).not.toContain('ResourceType');
    expect(emitBundle(models, 'ResourceList')).toContain(
      "export type ResourceType = ResourceList['resourceType'];",
    );
    expect(emitBundle(models, 'ResourceList')).toContain(
      'export type ExtractResource<K extends ResourceType> = Extract<',
    );
  });

  it('declares the symbol of a branded type once, and only when there is one', () => {
    const branded = emitBundle([
      {
        name: 'Reference',
        properties: [],
        typeParameter: { name: 'T', bound: 'string', brand: true },
      },
      { name: 'Other', properties: [] },
    ]);

    expect(branded.match(/declare const \w+: unique symbol;/g)).toHaveLength(1);
    expect(emitBundle([{ name: 'Other', properties: [] }])).not.toContain(
      'unique symbol',
    );
  });
});

describe('sharedNames', () => {
  const model = (
    name: string,
    refs: string[] = [],
  ): ReturnType<typeof buildDefinitionModel> => ({
    name,
    properties: refs.map((ref: string) => ({
      name: ref,
      required: false,
      type: { kind: 'ref', name: ref },
    })),
  });
  const union = { name: 'ResourceList', properties: [], unionOf: ['Patient'] };

  it('names what no resource owns and that refers to no resource', () => {
    expect(
      sharedNames(
        [
          model('Patient', ['HumanName', 'Patient_Contact', 'ResourceList']),
          model('Patient_Contact', ['HumanName']),
          model('HumanName', ['Period', 'Timing_Repeat']),
          model('Timing_Repeat'),
          model('Period'),
          union,
        ],
        'ResourceList',
      ),
    ).toEqual(['HumanName', 'Period', 'Timing_Repeat']);
  });

  it('leaves out a type that reaches a resource, and what refers to it', () => {
    expect(
      sharedNames(
        [
          model('DomainResource', ['ResourceList']),
          model('Wrapper', ['DomainResource']),
          model('Period'),
          union,
        ],
        'ResourceList',
      ),
    ).toEqual(['Period']);
  });

  it('names nothing without a resource union', () => {
    expect(sharedNames([model('Period')])).toEqual([]);
    expect(sharedNames([model('Period')], 'ResourceList')).toEqual([]);
  });
});

describe('emitReexport and emitBundleCompat', () => {
  it('exports the name of a type from the bundle', () => {
    expect(emitReexport('Patient')).toBe(
      "export type { Patient } from './index';\n",
    );
    expect(emitReexport('Period', 'datatypes')).toBe(
      "export type { Period } from './datatypes';\n",
    );
  });

  it('imports and re-exports the datatypes in the file of the rest', () => {
    expect(
      emitBundle([{ name: 'Other', properties: [] }], undefined, {}, [
        'Period',
        'Range',
      ]),
    ).toMatch(
      /^import type \{\n {2}Period,\n {2}Range,\n\} from '.\/datatypes';\n\nexport \* from '.\/datatypes';\n/,
    );
  });

  it('exports the bundle and each alias from it', () => {
    expect(emitBundleCompat({ AB: 'A_B' })).toBe(
      "export * from './index';\nexport type { A_B as AB } from './index';\n",
    );
  });
});

describe('generateBundle', () => {
  it('writes the bundle and a re-export per type, and they compile', () => {
    const out = tmp();
    const names = generateBundle(fixture.definitions, out, {
      extension: '.d.ts',
    });

    expect(readdirSync(out).sort()).toEqual(
      [...names.map((name: string) => `${name}.d.ts`), 'index.d.ts'].sort(),
    );
    expect(readFileSync(join(out, 'Period.d.ts'), 'utf-8')).toBe(
      emitReexport('Period'),
    );
    expect(typecheckDir(out)).toEqual([]);
  });

  it('declares the same types as the layout with a file per type', () => {
    const out = tmp();
    const names = generateTypes(fixture.definitions, join(out, 'files'));

    generateBundle(fixture.definitions, join(out, 'bundle'));
    // Each type of one layout where the other's is expected, in both directions.
    writeFileSync(
      join(out, 'same.ts'),
      names
        .flatMap((name: string) => [
          `import type { ${name} as Files_${name} } from './files/${name}';`,
          `import type { ${name} as Bundle_${name} } from './bundle/${name}';`,
          `export const to_${name} = (value: Files_${name}): Bundle_${name} => value;`,
          `export const from_${name} = (value: Bundle_${name}): Files_${name} => value;`,
        ])
        .join('\n'),
    );

    expect(names.length).toBeGreaterThan(3);
    expect(typecheckDir(out)).toEqual([]);
  });
});

describe('generate', () => {
  it('refuses to write a subset of a release as one file', () => {
    expect(() =>
      generate({
        version: 'R4',
        dataDir: join(__dirname, 'no-such-dir'),
        resources: ['Patient'],
        bundle: true,
        out: 'nowhere',
      }),
    ).toThrow('A subset of a release cannot be written as one file');
  });
});

const dataDir = join(__dirname, '..', 'data');

describe.skipIf(!existsSync(schemaPath(dataDir, 'R4')))(
  'R4 as the package has it',
  () => {
    let out: string;
    let names: string[];

    beforeAll(() => {
      out = tmp();
      names = generate({ version: 'R4', dataDir, out: join(out, 'files') });
      generate({
        version: 'R4',
        dataDir,
        out: join(out, 'bundle'),
        extension: '.d.ts',
      });
    }, 120_000);

    const bundled = (name: string): string =>
      readFileSync(join(out, 'bundle', 'R4', `${name}.d.ts`), 'utf-8');

    /** The declaration files of the package a program of one import loads. */
    const loaded = (specifier: string): string[] => {
      const entry = join(out, `uses-${specifier}.ts`);

      writeFileSync(
        entry,
        `import type * as Types from './bundle/R4/${specifier}';\nexport type T = typeof Types;\n`,
      );

      return ts
        .createProgram([entry], { noEmit: true, strict: true, types: [] })
        .getSourceFiles()
        .map((file: ts.SourceFile) => file.fileName)
        .filter((file: string) => file.includes('/bundle/R4/'))
        .map((file: string) => file.split('/').pop() as string)
        .sort();
    };

    it('is two files of declarations when written as .d.ts', () => {
      expect(bundled('datatypes')).not.toMatch(/^(import|export \*) /m);
      expect(bundled('datatypes')).toContain('export interface HumanName {');
      expect(
        bundled('datatypes').match(/^declare const \w+: unique symbol;$/gm),
      ).toHaveLength(1);
      expect(bundled('index').match(/^.* from '.+';$/gm)).toEqual([
        "} from './datatypes';",
        "export * from './datatypes';",
      ]);
      expect(bundled('index')).toContain('export interface Patient {');
      expect(bundled('index')).not.toContain('export interface HumanName {');
      expect(bundled('index')).not.toMatch(/unique symbol;$/m);
    });

    it('loads only the datatypes for a datatype', () => {
      expect(loaded('HumanName')).toEqual(['HumanName.d.ts', 'datatypes.d.ts']);
      expect(loaded('Patient')).toEqual([
        'Patient.d.ts',
        'datatypes.d.ts',
        'index.d.ts',
      ]);
      expect(loaded('index')).toEqual(['datatypes.d.ts', 'index.d.ts']);
    });

    it('keeps a file for every type and the compat entry point', () => {
      expect(readdirSync(join(out, 'bundle', 'R4')).sort()).toEqual(
        [...names, 'compat', 'datatypes', 'index']
          .map((name: string) => `${name}.d.ts`)
          .sort(),
      );
      expect(bundled('Patient')).toBe(emitReexport('Patient'));
      expect(bundled('HumanName')).toBe(emitReexport('HumanName', 'datatypes'));
      expect(bundled('compat')).toContain("export * from './index';");
      expect(bundled('compat')).toContain(
        "export type { Claim_SubDetail as ClaimItemDetailSubDetail } from './index';",
      );
    });

    it('declares the same types as the layout with a file per type', () => {
      writeFileSync(
        join(out, 'same.ts'),
        names
          .flatMap((name: string) => [
            `import type { ${name} as Files_${name} } from './files/R4/${name}';`,
            `import type { ${name} as Bundle_${name} } from './bundle/R4/${name}';`,
            `export const to_${name} = (value: Files_${name}): Bundle_${name} => value;`,
            `export const from_${name} = (value: Bundle_${name}): Files_${name} => value;`,
          ])
          .join('\n'),
      );

      expect(typecheckDir(out)).toEqual([]);
    }, 120_000);
  },
);
