type DetectedImageFormat = 'jpeg' | 'png' | 'webp' | 'gif' | 'bmp' | 'heic' | 'avif' | 'unknown';

interface DeclaredImage {
  type: string;
  name: string;
  size: number;
}

interface ImageBytes {
  head: Uint8Array;
  tail: Uint8Array;
}

interface JpegDetails {
  width?: number;
  height?: number;
  isProgressive?: boolean;
  componentCount?: number;
  hasIccProfile?: boolean;
  exifOrientation?: number;
}

interface ImageDecodeDiagnostics extends JpegDetails {
  detectedFormat: DetectedImageFormat;
  declaredType: string;
  extension: string;
  isDeclaredTypeMismatch: boolean;
  fileSize: number;
  hasJpegEndMarker?: boolean;
}

const HEAD_BYTES_TO_INSPECT = 256 * 1024;
const TAIL_BYTES_TO_INSPECT = 2;
const MAX_EXTENSION_LENGTH = 5;

const MIME_BY_FORMAT: Partial<Record<DetectedImageFormat, string>> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  heic: 'image/heic',
  avif: 'image/avif',
};

const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1']);
const AVIF_BRANDS = new Set(['avif', 'avis']);

const SOF_MARKERS_WITH_FRAME_HEADER = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);
const PROGRESSIVE_SOF_MARKERS = new Set([0xc2, 0xc6, 0xca, 0xce]);
const MARKER_START_OF_SCAN = 0xda;
const MARKER_APP1 = 0xe1;
const MARKER_APP2 = 0xe2;

const asciiAt = (bytes: Uint8Array, offset: number, length: number): string =>
  String.fromCharCode(...bytes.subarray(offset, offset + length));

const readUint16 = (bytes: Uint8Array, offset: number, isLittleEndian = false): number =>
  isLittleEndian
    ? bytes[offset] | (bytes[offset + 1] << 8)
    : (bytes[offset] << 8) | bytes[offset + 1];

const readUint32 = (bytes: Uint8Array, offset: number, isLittleEndian = false): number => {
  const [b0, b1, b2, b3] = bytes.subarray(offset, offset + 4);
  const value = isLittleEndian
    ? (b3 << 24) | (b2 << 16) | (b1 << 8) | b0
    : (b0 << 24) | (b1 << 16) | (b2 << 8) | b3;
  return value >>> 0;
};

const detectImageFormat = (bytes: Uint8Array): DetectedImageFormat => {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (asciiAt(bytes, 1, 3) === 'PNG') return 'png';
  if (asciiAt(bytes, 0, 3) === 'GIF') return 'gif';
  if (asciiAt(bytes, 0, 2) === 'BM') return 'bmp';
  if (asciiAt(bytes, 0, 4) === 'RIFF' && asciiAt(bytes, 8, 4) === 'WEBP') return 'webp';
  if (asciiAt(bytes, 4, 4) !== 'ftyp') return 'unknown';

  const brand = asciiAt(bytes, 8, 4);
  if (AVIF_BRANDS.has(brand)) return 'avif';
  if (HEIC_BRANDS.has(brand)) return 'heic';
  return 'unknown';
};

const extractExtension = (fileName: string): string => {
  const dotIndex = fileName.lastIndexOf('.');
  if (dotIndex < 0) return '';
  const extension = fileName.slice(dotIndex + 1).toLowerCase();
  const isPlainExtension = /^[a-z0-9]+$/.test(extension) && extension.length <= MAX_EXTENSION_LENGTH;
  return isPlainExtension ? extension : '';
};

const readExifOrientation = (bytes: Uint8Array, segmentStart: number, segmentEnd: number) => {
  const tiffStart = segmentStart + 6;
  const isLittleEndian = asciiAt(bytes, tiffStart, 2) === 'II';
  const firstIfdOffset = readUint32(bytes, tiffStart + 4, isLittleEndian);
  const ifdStart = tiffStart + firstIfdOffset;
  const entryCount = readUint16(bytes, ifdStart, isLittleEndian);
  const ORIENTATION_TAG = 0x0112;

  for (let entry = 0; entry < entryCount; entry++) {
    const entryStart = ifdStart + 2 + entry * 12;
    if (entryStart + 12 > segmentEnd) return undefined;
    if (readUint16(bytes, entryStart, isLittleEndian) === ORIENTATION_TAG) {
      return readUint16(bytes, entryStart + 8, isLittleEndian);
    }
  }
  return undefined;
};

const readJpegDetails = (bytes: Uint8Array): JpegDetails => {
  const details: JpegDetails = {};
  let offset = 2;

  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) break;
    const marker = bytes[offset + 1];
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (marker === MARKER_START_OF_SCAN) break;

    const segmentLength = readUint16(bytes, offset + 2);
    const segmentStart = offset + 4;
    const segmentEnd = offset + 2 + segmentLength;

    if (SOF_MARKERS_WITH_FRAME_HEADER.has(marker)) {
      details.isProgressive = PROGRESSIVE_SOF_MARKERS.has(marker);
      details.height = readUint16(bytes, segmentStart + 1);
      details.width = readUint16(bytes, segmentStart + 3);
      details.componentCount = bytes[segmentStart + 5];
    }
    if (marker === MARKER_APP2 && asciiAt(bytes, segmentStart, 11) === 'ICC_PROFILE') {
      details.hasIccProfile = true;
    }
    if (marker === MARKER_APP1 && asciiAt(bytes, segmentStart, 4) === 'Exif') {
      details.exifOrientation = readExifOrientation(bytes, segmentStart, segmentEnd);
    }
    offset = segmentEnd;
  }
  return details;
};

const hasJpegEndMarker = (tail: Uint8Array): boolean =>
  tail.length >= 2 && tail[tail.length - 2] === 0xff && tail[tail.length - 1] === 0xd9;

/**
 * Describes why an image the browser refused to decode might be undecodable.
 * Reads only structure (magic bytes, JPEG headers), never pixels or file content.
 */
const diagnoseImageDecode = (
  { head, tail }: ImageBytes,
  declared: DeclaredImage,
): ImageDecodeDiagnostics => {
  const detectedFormat = detectImageFormat(head);
  const base: ImageDecodeDiagnostics = {
    detectedFormat,
    declaredType: declared.type,
    extension: extractExtension(declared.name),
    isDeclaredTypeMismatch: MIME_BY_FORMAT[detectedFormat] !== declared.type,
    fileSize: declared.size,
  };
  if (detectedFormat !== 'jpeg') return base;

  return { ...base, ...readJpegDetails(head), hasJpegEndMarker: hasJpegEndMarker(tail) };
};

export { diagnoseImageDecode, HEAD_BYTES_TO_INSPECT, TAIL_BYTES_TO_INSPECT };
export type { ImageDecodeDiagnostics, ImageBytes };
