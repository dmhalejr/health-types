import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { gunzipSync, unzipSync } from 'fflate';
import { download, fetchWithTimeout } from '../retriever/fetcher';

/**
 * Clinical data from outside HL7's own examples, which are mostly conformance
 * resources. Each archive is pinned by its SHA-256, so a result is a statement
 * about exactly these bytes.
 */
export interface Corpus {
  name: string;
  title: string;
  /** What is taken from the archive, in words. */
  selection: string;
  url: string;
  sha256: string;
  format: 'fhir-package' | 'synthea-zip';
}

/** All three are FHIR R4. */
export const CORPUS_RELEASE = 'R4' as const;

/** Patient records read from the Synthea archive, and resources kept of each type. */
const SYNTHEA_RECORDS = 15;
const SYNTHEA_PER_TYPE = 20;

export const CORPORA: Corpus[] = [
  {
    name: 'us-core',
    title: 'US Core 8.0.1',
    selection: 'Every example resource of the implementation guide package.',
    url: 'https://packages.fhir.org/hl7.fhir.us.core/8.0.1',
    sha256: '3c02eef48ef10617021bee95e58cbc66d596ceda8cada24b72000d33ad67c464',
    format: 'fhir-package',
  },
  {
    name: 'ips',
    title: 'International Patient Summary 2.0.1',
    selection: 'Every example resource of the implementation guide package.',
    url: 'https://packages.fhir.org/hl7.fhir.uv.ips/2.0.1',
    sha256: '7183242b70fb2a9058aa3701fb607517a3c2fd0e3100d1d8c538d744c2adf799',
    format: 'fhir-package',
  },
  {
    name: 'synthea',
    title: 'Synthea sample data, November 2021',
    selection: `The resources inside the first ${SYNTHEA_RECORDS} patient records in file-name order: up to ${SYNTHEA_PER_TYPE} of each resource type, taken in turn from every record. The shared hospital and practitioner files are left out, so there is no Organization, Practitioner or Location.`,
    url: 'https://synthetichealth.github.io/synthea-sample-data/downloads/synthea_sample_data_fhir_r4_nov2021.zip',
    sha256: '6d3c5433bcae4791bc5c30469d1445b430fb4894d5c13bda15fee0584bbd7778',
    format: 'synthea-zip',
  },
];

export interface CorpusResource {
  resourceType: string;
  json: string;
}

const decoder = new TextDecoder();

/** The files of an uncompressed tar archive, by path. */
export const untar = (tar: Uint8Array): Record<string, Uint8Array> => {
  const files: Record<string, Uint8Array> = {};
  const text = (start: number, length: number): string =>
    decoder.decode(tar.subarray(start, start + length)).replace(/\0.*$/s, '');
  let longName: string | undefined;

  for (let offset = 0; offset + 512 <= tar.length; ) {
    const name = text(offset, 100);

    if (name === '') break;

    const size = parseInt(text(offset + 124, 12).trim() || '0', 8);
    const type = text(offset + 156, 1);
    const prefix = text(offset + 345, 155);
    const body = tar.subarray(offset + 512, offset + 512 + size);

    if (type === 'x' || type === 'g') {
      // A pax header can rename the next entry; reading on would file it under the wrong name.
      throw new Error(
        'This tar archive uses pax headers, which are not supported',
      );
    }

    if (type === 'L') {
      // GNU long name: the body is the name of the next entry.
      longName = decoder.decode(body).replace(/\0.*$/s, '');
    } else {
      if (type === '0' || type === '') {
        files[longName ?? (prefix ? `${prefix}/${name}` : name)] = body;
      }
      longName = undefined;
    }

    offset += 512 + Math.ceil(size / 512) * 512;
  }

  return files;
};

const parse = (bytes: Uint8Array): unknown => {
  try {
    return JSON.parse(decoder.decode(bytes).replace(/^\uFEFF/, ''));
  } catch {
    return undefined;
  }
};

const asResource = (value: unknown): CorpusResource[] => {
  const type = (value as { resourceType?: unknown } | undefined)?.resourceType;

  return typeof type === 'string' && /^[A-Za-z]+$/.test(type)
    ? [{ resourceType: type, json: JSON.stringify(value) }]
    : [];
};

const byName = (files: Record<string, Uint8Array>): string[] =>
  Object.keys(files).sort();

/** The example resources of a FHIR implementation guide package (`package/example/*.json`). */
export const packageExamples = (tgz: Uint8Array): CorpusResource[] => {
  const files = untar(gunzipSync(tgz));

  return byName(files)
    .filter((path: string) => /^package\/example\/[^/]+\.json$/.test(path))
    .flatMap((path: string) => asResource(parse(files[path])));
};

/**
 * Up to `perType` resources of each type, taken in turn from every record: the
 * first of a type from each record, then the second of each, and so on. One
 * record alone would fill the sample of most types with one patient's data.
 */
export const spreadByType = (
  records: CorpusResource[][],
  perType: number,
): CorpusResource[] => {
  const types = [
    ...new Set(
      records.flatMap((record: CorpusResource[]) =>
        record.map(({ resourceType }: CorpusResource) => resourceType),
      ),
    ),
  ].sort();

  return types.flatMap((type: string) => {
    const perRecord = records.map((record: CorpusResource[]) =>
      record.filter(
        ({ resourceType }: CorpusResource) => resourceType === type,
      ),
    );
    const depth = Math.max(...perRecord.map((list) => list.length));
    const taken: CorpusResource[] = [];

    for (let turn = 0; turn < depth && taken.length < perType; turn += 1) {
      perRecord.forEach((list: CorpusResource[]) => {
        if (list[turn] && taken.length < perType) taken.push(list[turn]);
      });
    }

    return taken;
  });
};

/** Resources inside the first patient records of a Synthea archive. */
export const syntheaResources = (zip: Uint8Array): CorpusResource[] => {
  const names: string[] = [];

  // First pass: names only, nothing is decompressed.
  unzipSync(zip, {
    filter: ({ name }) => {
      if (/^fhir\/[^/]+\.json$/.test(name)) names.push(name);

      return false;
    },
  });

  // Hospital and practitioner files are shared by every record, so they are left out.
  const chosen = new Set(
    names
      .filter((name: string) => !/Information\d+\.json$/.test(name))
      .sort()
      .slice(0, SYNTHEA_RECORDS),
  );
  const files = unzipSync(zip, { filter: ({ name }) => chosen.has(name) });

  return spreadByType(
    byName(files).map((path: string) =>
      (
        (parse(files[path]) as { entry?: { resource?: unknown }[] } | undefined)
          ?.entry ?? []
      ).flatMap((entry) => asResource(entry.resource)),
    ),
    SYNTHEA_PER_TYPE,
  );
};

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex');

/** Downloads a corpus once into `<dataDir>/corpora/` and refuses bytes that are not the pinned ones. */
export const loadCorpus = async (
  corpus: Corpus,
  dataDir: string,
  log: (message: string) => void,
): Promise<CorpusResource[]> => {
  const directory = join(dataDir, 'corpora');
  const file = join(directory, `${corpus.name}.archive`);

  if (!existsSync(file) || sha256(readFileSync(file)) !== corpus.sha256) {
    log(`${corpus.title}: downloading ${corpus.url}`);
    const bytes = await download(corpus.url, fetchWithTimeout);

    if (sha256(bytes) !== corpus.sha256) {
      throw new Error(
        `${
          corpus.url
        } is not the archive this comparison is pinned to (SHA-256 ${sha256(
          bytes,
        )}, expected ${corpus.sha256})`,
      );
    }

    mkdirSync(directory, { recursive: true });
    writeFileSync(file, bytes);
  }

  const bytes = readFileSync(file);

  return corpus.format === 'fhir-package'
    ? packageExamples(bytes)
    : syntheaResources(bytes);
};
