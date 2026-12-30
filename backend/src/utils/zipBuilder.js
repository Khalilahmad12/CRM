import zlib from 'node:zlib';

const ZIP_LOCAL_FILE_HEADER_SIG = 0x04034b50;
const ZIP_CENTRAL_DIR_HEADER_SIG = 0x02014b50;
const ZIP_END_OF_CENTRAL_DIR_SIG = 0x06054b50;
const UTF8_FLAG = 0x0800;
const METHOD_DEFLATE = 8;
const METHOD_STORE = 0;

/**
 * Computes DOS date/time integers from a JS Date object for ZIP headers.
 */
function toDosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

/**
 * Sanitizes an archive entry filename to prevent directory traversal or
 * invalid filesystem characters on Windows/macOS/Linux.
 */
export function sanitizeArchiveEntryName(name, fallback = 'document.pdf') {
  const cleaned = String(name || '')
    .replace(/\\/g, '/')
    .split('/')
    .pop()
    .replace(/[^\p{L}\p{N}._-]+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, 120);
  return cleaned || fallback;
}

/**
 * Ensures unique filenames inside a ZIP archive (e.g. file.pdf, file-2.pdf).
 */
function makeUniqueName(rawName, usedNames) {
  const safe = sanitizeArchiveEntryName(rawName);
  if (!usedNames.has(safe.toLowerCase())) {
    usedNames.add(safe.toLowerCase());
    return safe;
  }

  const extIndex = safe.lastIndexOf('.');
  const base = extIndex > 0 ? safe.slice(0, extIndex) : safe;
  const ext = extIndex > 0 ? safe.slice(extIndex) : '';
  let counter = 2;
  while (usedNames.has(`${base}-${counter}${ext}`.toLowerCase())) {
    counter += 1;
  }
  const unique = `${base}-${counter}${ext}`;
  usedNames.add(unique.toLowerCase());
  return unique;
}

/**
 * Builds a standards-compliant in-memory ZIP archive Buffer using Node's
 * built-in zlib (deflate + crc32) with zero external dependencies and no
 * temporary files left on disk.
 *
 * @param {Array<{ name: string, data: Buffer }>} entries
 * @returns {Buffer}
 */
export function buildZipArchive(entries = []) {
  const { dosTime, dosDate } = toDosDateTime(new Date());
  const usedNames = new Set();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const fileName = makeUniqueName(entry.name, usedNames);
    const nameBuf = Buffer.from(fileName, 'utf8');
    const uncompressed = Buffer.isBuffer(entry.data)
      ? entry.data
      : Buffer.from(entry.data || '');
    const crc = zlib.crc32(uncompressed) >>> 0;

    // Use deflate when smaller; otherwise store uncompressed (PDFs are often pre-compressed)
    const deflated = zlib.deflateRawSync(uncompressed, { level: 6 });
    const useDeflate = deflated.length < uncompressed.length;
    const payload = useDeflate ? deflated : uncompressed;
    const method = useDeflate ? METHOD_DEFLATE : METHOD_STORE;

    // Local file header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(ZIP_LOCAL_FILE_HEADER_SIG, 0);
    localHeader.writeUInt16LE(20, 4); // version needed to extract (2.0)
    localHeader.writeUInt16LE(UTF8_FLAG, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra field length

    localParts.push(localHeader, nameBuf, payload);

    // Central directory header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(ZIP_CENTRAL_DIR_HEADER_SIG, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(UTF8_FLAG, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk number start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // relative offset of local header

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const endOfCentral = Buffer.alloc(22);
  endOfCentral.writeUInt32LE(ZIP_END_OF_CENTRAL_DIR_SIG, 0);
  endOfCentral.writeUInt16LE(0, 4); // disk num
  endOfCentral.writeUInt16LE(0, 6); // central dir disk num
  endOfCentral.writeUInt16LE(entries.length, 8);
  endOfCentral.writeUInt16LE(entries.length, 10);
  endOfCentral.writeUInt32LE(centralDirBuf.length, 12);
  endOfCentral.writeUInt32LE(offset, 16);
  endOfCentral.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...localParts, centralDirBuf, endOfCentral]);
}
