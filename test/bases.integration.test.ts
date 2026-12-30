import { existsSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generate } from '../tools/generator';
import { FhirVersion, schemaPath } from '../tools/generator/load';
import { makeTempDir, removeTempDir } from './helpers/tempDir';
import { typecheckDir } from './helpers/typecheck';

const dataDir = join(__dirname, '..', 'data');

/** Code a consumer writes against the base types; it must compile as it stands. */
const USAGE = `import type {
  Binary,
  Bundle,
  DomainResource,
  Parameters,
  Patient,
  Resource,
  ResourceList,
} from './index';

// Every resource is a Resource.
export const any = (resource: ResourceList): Resource => resource;

// Every resource but the three that derive from Resource is a DomainResource.
export const domain = (
  resource: Exclude<ResourceList, Binary | Bundle | Parameters>,
): DomainResource => resource;

export const patient = (resource: Patient): DomainResource => resource;

// The common fields are there without narrowing.
export const describe = (resource: Resource): string =>
  \`\${resource.resourceType}/\${resource.id ?? ''} \${
    resource.meta?.versionId ?? ''
  }\`;

export const narrative = (resource: DomainResource): string | undefined =>
  resource.text?.div;

export const contained = (resource: DomainResource): ResourceList[] =>
  resource.contained ?? [];

// An interface can extend a base, which a union cannot offer.
export interface Custom extends DomainResource {
  resourceType: 'Custom';
  flag?: boolean;
}

export const custom: Custom = { resourceType: 'Custom', flag: true };

// @ts-expect-error resourceType is required
export const anonymous: Resource = { id: '1' };

// @ts-expect-error id is a string
export const numbered: Resource = { resourceType: 'Patient', id: 1 };

export const wrongNarrative: DomainResource = {
  resourceType: 'Patient',
  // @ts-expect-error text is a Narrative
  text: 'plain',
};
`;

const fromSchema = (version: FhirVersion): string[] =>
  Object.keys(
    JSON.parse(readFileSync(schemaPath(dataDir, version), 'utf-8')).definitions,
  );

describe.each(['R4', 'R4B', 'R5'] as const)(
  'base resource types of %s',
  (version: FhirVersion) => {
    describe.skipIf(!existsSync(schemaPath(dataDir, version)))(
      'generated from the structure definitions',
      () => {
        let out: string;
        let outDir: string;
        let names: string[];
        const read = (name: string): string =>
          readFileSync(join(outDir, `${name}.ts`), 'utf-8');
        const propertiesOf = (name: string): string[] =>
          [...read(name).matchAll(/^ {2}(\w+)\??:/gm)].map(
            (match: RegExpMatchArray) => match[1],
          );

        beforeAll(() => {
          out = makeTempDir({});
          outDir = join(out, version);
          names = generate({ version, dataDir, out });
        });
        afterAll(() => removeTempDir(out));

        it('adds the two types HL7 leaves out of the schema, and nothing else', () => {
          const schema = fromSchema(version);

          expect(schema).not.toContain('Resource');
          expect(schema).not.toContain('DomainResource');
          expect(
            names.filter((name: string) => !schema.includes(name)),
          ).toEqual(['DomainResource', 'Resource']);
        });

        it('gives Resource the elements of the abstract Resource', () => {
          expect(propertiesOf('Resource')).toEqual([
            'resourceType',
            'id',
            'meta',
            'implicitRules',
            '_implicitRules',
            'language',
            '_language',
          ]);
          expect(read('Resource')).toContain('  resourceType: string;');
        });

        it('gives DomainResource narrative, contained resources and extensions as well', () => {
          expect(propertiesOf('DomainResource')).toEqual([
            ...propertiesOf('Resource'),
            'text',
            'contained',
            'extension',
            'modifierExtension',
          ]);
          expect(read('DomainResource')).toContain(
            '  contained?: ResourceList[];',
          );
        });

        it('declares each common field exactly as a resource does', () => {
          const field = (name: string, property: string): string | undefined =>
            read(name).match(
              new RegExp(`^ {2}${property}\\??:[^;]*;`, 'm'),
            )?.[0];

          propertiesOf('Resource')
            .filter((property: string) => property !== 'resourceType')
            .forEach((property: string) =>
              expect(field('Resource', property), property).toBe(
                field('Binary', property),
              ),
            );
          propertiesOf('DomainResource')
            .filter((property: string) => property !== 'resourceType')
            .forEach((property: string) =>
              expect(field('DomainResource', property), property).toBe(
                field('Patient', property),
              ),
            );
        });

        it('keeps the bases out of the resource union', () => {
          expect(read('ResourceList')).not.toMatch(/\| (Domain)?Resource\b/);
        });

        it('exports them from the entry point', () => {
          expect(read('index')).toContain(
            "export type { Resource } from './Resource';",
          );
          expect(read('index')).toContain(
            "export type { DomainResource } from './DomainResource';",
          );
        });

        it('accepts every resource as its base, and lets an interface extend one', () => {
          writeFileSync(join(outDir, 'usage.ts'), USAGE);

          expect(typecheckDir(outDir)).toEqual([]);
        }, 120_000);
      },
    );
  },
);
