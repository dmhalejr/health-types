import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import type * as TypeScript from 'typescript';
import { ComparedPackage, PACKAGES } from './packages';

/**
 * Whether calls to FHIR client libraries compile with each type package's R4
 * types, without a cast. The interop measurement compares types with types;
 * this one compiles the calls an application makes.
 */

export interface ClientLibrary {
  name: string;
  /** npm version to install; a result is a statement about exactly this version. */
  version: string;
  /** The import that brings the client's type into scope as `alias`. */
  importLine: string;
  alias: string;
}

export const CLIENT_RELEASE = 'R4';

export const CLIENT_LIBRARIES: ClientLibrary[] = [
  {
    name: 'fhirclient',
    version: '3.0.2',
    // Its export map lists "types" after "import", so the compiler finds no
    // declarations through the package name; the file is imported directly.
    importLine:
      "import type Fhirclient from '../node_modules/fhirclient/types/Client';",
    alias: 'Fhirclient',
  },
  {
    name: 'fhir-kit-client',
    version: '2.0.3',
    importLine:
      "import type { Client as FhirKitClient } from 'fhir-kit-client';",
    alias: 'FhirKitClient',
  },
  {
    name: '@medplum/core',
    version: '5.3.1',
    importLine: "import type { MedplumClient } from '@medplum/core';",
    alias: 'MedplumClient',
  },
];

export interface ClientCall {
  library: string;
  /** What the application does, as the table shows it. */
  call: string;
  /** One line that compiles when the call needs no cast; `client` is the library's client. */
  body: string;
}

export const CLIENT_CALLS: ClientCall[] = [
  {
    library: 'fhirclient',
    call: 'Read a resource: `client.request<Patient>(url)`',
    body: "(): Promise<Patient> => client.request<Patient>('Patient/1')",
  },
  {
    library: 'fhirclient',
    call: 'Read the patient in context: `client.patient.read()`',
    body: '(): Promise<Patient> => client.patient.read()',
  },
  {
    library: 'fhirclient',
    call: 'Search: `client.request<Bundle<Patient>>(url)`',
    body: "(): Promise<Bundle<Patient>> => client.request<Bundle<Patient>>('Patient?name=a')",
  },
  {
    library: 'fhirclient',
    call: 'Create: `client.create(patient)`',
    body: '(patient: Patient): Promise<Patient> => client.create<Patient>(patient)',
  },
  {
    library: 'fhir-kit-client',
    call: 'Read a resource: `client.read({ resourceType, id })`',
    body: "async (): Promise<Patient> => client.read({ resourceType: 'Patient', id: '1' })",
  },
  {
    library: 'fhir-kit-client',
    call: 'Create: `client.create({ resourceType, body: patient })`',
    body: "(patient: Patient): unknown => client.create({ resourceType: 'Patient', body: patient })",
  },
  {
    library: '@medplum/core',
    call: "Read a resource: `medplum.readResource('Patient', id)`",
    body: "async (): Promise<Patient> => client.readResource('Patient', '1')",
  },
  {
    library: '@medplum/core',
    call: 'Create: `medplum.createResource(patient)`',
    body: '(patient: Patient): unknown => client.createResource(patient)',
  },
];

export interface ClientResult {
  library: string;
  call: string;
  /** Per type package: the call compiles without a cast. */
  withoutCast: Record<string, boolean>;
}

export interface ClientReport {
  release: string;
  libraries: { name: string; version: string }[];
  results: ClientResult[];
}

const HEADER_LINES = CLIENT_LIBRARIES.length + 1;

/** Every call as one line, typed with the `Patient` and `Bundle` of one type package. */
export const clientSource = (specifier: string): string =>
  [
    ...CLIENT_LIBRARIES.map(({ importLine }: ClientLibrary) => importLine),
    `import type { Bundle, Patient } from '${specifier}';`,
    ...CLIENT_CALLS.map(({ library, body }: ClientCall, index: number) => {
      const { alias } = CLIENT_LIBRARIES.find(
        ({ name }: ClientLibrary) => name === library,
      ) as ClientLibrary;

      return `export const call_${index} = (client: ${alias}) => ${body};`;
    }),
  ].join('\n');

/** Codes for a module or a name that does not resolve: a broken measurement, not a result. */
const UNRESOLVED = [2305, 2307, 2614, 2724];

/** The indexes of the calls that do not compile with the types of `specifier`. */
const failing = (
  ts: typeof TypeScript,
  file: string,
  specifier: string,
): Set<number> => {
  writeFileSync(file, clientSource(specifier));

  const program = ts.createProgram([file], {
    noEmit: true,
    strict: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: 100 as TypeScript.ModuleResolutionKind,
    types: [],
    skipLibCheck: true,
  });
  const sourceFile = program.getSourceFile(file) as TypeScript.SourceFile;

  return new Set(
    program
      .getSemanticDiagnostics(sourceFile)
      .map((diagnostic: TypeScript.Diagnostic) => {
        const { line } = sourceFile.getLineAndCharacterOfPosition(
          diagnostic.start as number,
        );

        if (UNRESOLVED.includes(diagnostic.code) || line < HEADER_LINES) {
          throw new Error(
            ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'),
          );
        }

        return line - HEADER_LINES;
      }),
  );
};

/** The type packages that have the release the calls are written for. */
export const clientPackages = (): ComparedPackage[] =>
  PACKAGES.filter(({ modules }: ComparedPackage) => modules[CLIENT_RELEASE]);

/** The module of a package that exports every R4 type. */
export const releaseSpecifier = ({ name, modules }: ComparedPackage): string =>
  name === 'health-types'
    ? `health-types/${CLIENT_RELEASE}`
    : (modules[CLIENT_RELEASE] as (resourceType: string) => string)('Patient');

export const measureClients = (
  app: string,
  log: (message: string) => void,
): ClientReport => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const ts: typeof TypeScript = require(join(
    app,
    'node_modules',
    'typescript',
  ));
  const dir = join(app, 'interop');

  mkdirSync(dir, { recursive: true });

  const failed = clientPackages().map(
    (pkg: ComparedPackage): [string, Set<number>] => {
      log(`client libraries: ${pkg.name}`);

      return [
        pkg.name,
        failing(ts, join(dir, 'clients.ts'), releaseSpecifier(pkg)),
      ];
    },
  );

  return {
    release: CLIENT_RELEASE,
    libraries: CLIENT_LIBRARIES.map(({ name, version }: ClientLibrary) => ({
      name,
      version,
    })),
    results: CLIENT_CALLS.map(
      ({ library, call }: ClientCall, index: number) => ({
        library,
        call,
        withoutCast: Object.fromEntries(
          failed.map(([name, indexes]: [string, Set<number>]) => [
            name,
            !indexes.has(index),
          ]),
        ),
      }),
    ),
  };
};

/** The table for docs/comparison.md. */
export const clientTable = ({ libraries, results }: ClientReport): string => {
  const packages = Object.keys(results[0].withoutCast);
  const version = (library: string): string =>
    (libraries.find(({ name }) => name === library) as { version: string })
      .version;

  return [
    `| Library | Call | ${packages
      .map((name: string) => `\`${name}\``)
      .join(' | ')} |`,
    `|---|---|${packages.map(() => '---').join('|')}|`,
    ...results.map(
      ({ library, call, withoutCast }: ClientResult) =>
        `| \`${library}\` ${version(library)} | ${call} | ${packages
          .map((name: string) => (withoutCast[name] ? 'no cast' : 'cast'))
          .join(' | ')} |`,
    ),
  ].join('\n');
};
