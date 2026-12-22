import { UnzipFileInfo, unzipSync } from 'fflate';
import { KEPT_FILES, OPTIONAL_FILES, SCHEMA_ARCHIVE } from './constants';

export interface ExtractedDefinitions {
  /** Kept definition files, by file name. */
  files: Record<string, Uint8Array>;
  /** Contents of the inner schema archive, by relative path. */
  schemaFiles: Record<string, Uint8Array>;
}

const dirname = (path: string): string =>
  path.split('/').slice(0, -1).join('/');

const basename = (path: string): string => path.split('/').pop() as string;

/** Ceiling on what one archive may expand to, so a hostile zip cannot exhaust memory. */
const MAX_UNZIPPED_BYTES = 1024 * 1024 * 1024;

/**
 * An `unzipSync` filter that keeps the entries `accept` allows (all by
 * default) but refuses an archive whose accepted entries add up to more than
 * `limit` bytes.
 *
 * Both sizes come from the zip's headers, which the sender controls. A deflated
 * entry never expands past its declared size, but a stored one is copied at its
 * compressed size whatever it declares, so the two must agree there, and each
 * entry counts as the larger of them.
 */
export const withinSizeLimit = (
  accept: (name: string) => boolean = () => true,
  limit: number = MAX_UNZIPPED_BYTES,
): ((file: UnzipFileInfo) => boolean) => {
  let total = 0;

  return (file) => {
    if (!accept(file.name)) return false;

    if (file.compression === 0 && file.size !== file.originalSize) {
      throw new Error(
        `Refusing archive: stored entry "${file.name}" misstates its size`,
      );
    }

    total += Math.max(file.size, file.originalSize);

    if (total > limit) {
      throw new Error(`Refusing archive: it expands past ${limit} bytes`);
    }

    return true;
  };
};

/** Archive entries come from the network, so refuse paths that could escape. */
export const assertSafePath = (path: string): void => {
  if (
    path.startsWith('/') ||
    path.includes('\\') ||
    path.split('/').includes('..')
  ) {
    throw new Error(`Refusing unsafe path in archive: "${path}"`);
  }
};

/**
 * Reads the HL7 `definitions.json.zip`. The schema archive sits at the zip
 * root for R5 but under a `definitions.json/` directory for R4B, so the
 * other files are taken from the same directory as the schema archive.
 */
export const extractDefinitions = (zip: Uint8Array): ExtractedDefinitions => {
  const outer = unzipSync(zip, { filter: withinSizeLimit() });
  const schemaEntry = Object.keys(outer).find(
    (path: string) => basename(path) === SCHEMA_ARCHIVE,
  );

  if (!schemaEntry) {
    throw new Error(`Archive does not contain ${SCHEMA_ARCHIVE}`);
  }

  const directory = dirname(schemaEntry);
  const entryFor = (name: string): string =>
    directory ? `${directory}/${name}` : name;

  const missing = KEPT_FILES.filter((name: string) => !outer[entryFor(name)]);

  if (missing.length > 0) {
    throw new Error(`Archive is missing: ${missing.join(', ')}`);
  }

  const schemaFiles = Object.fromEntries(
    Object.entries(
      unzipSync(outer[schemaEntry], { filter: withinSizeLimit() }),
    ).filter(([path]: [string, Uint8Array]) => !path.endsWith('/')),
  );

  Object.keys(schemaFiles).forEach(assertSafePath);

  if (Object.keys(schemaFiles).length === 0) {
    throw new Error(`${SCHEMA_ARCHIVE} is empty`);
  }

  return {
    files: Object.fromEntries(
      [
        ...KEPT_FILES,
        ...OPTIONAL_FILES.filter((name: string) => outer[entryFor(name)]),
      ].map((name: string) => [name, outer[entryFor(name)]]),
    ),
    schemaFiles,
  };
};
