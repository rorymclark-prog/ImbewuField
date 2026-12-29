import { parse } from 'exifr';
import { fail, hash, originalType } from './policy';
import { type ConnectorStorage, type Context } from './storage';
import { type ConnectorMedia } from './media';

export async function inspectPhoto(c:Context, store:ConnectorStorage, media:ConnectorMedia, source:{assetId?:string; jpegExifBase64?:string}) {
  if (!!source.assetId === !!source.jpegExifBase64) fail('Provide one authorised attachment or one JPEG metadata segment.');
  let bytes:Buffer;
  if (source.assetId) {
    const asset = await media.asset(c,source.assetId);
    if (!asset.mime?.startsWith('image/') || asset.size > 25 * 1024 * 1024) fail('Select a supported photograph.');
    [bytes] = await store.bucket().file(asset.path).download();
    if (hash(bytes) !== asset.sha256 || bytes.length !== asset.size || !originalType(bytes,asset.mime)) fail('Photo verification failed.',422);
  } else {
    bytes = Buffer.from(source.jpegExifBase64!, 'base64');
    if (!originalType(bytes,'image/jpeg') || bytes.length < 6 || bytes.length > 65541 || bytes[3] !== 0xe1 ||
        bytes.readUInt16BE(4) !== bytes.length - 6 || bytes.subarray(6,12).toString('hex') !== '457869660000' ||
        bytes.readUInt16BE(bytes.length-2) !== 0xffd9) fail('Use a JPEG EXIF segment from the photo helper, without the image pixels.');
  }
  // The parser accepts URLs too. Only supply a verified buffer and never
  // return identifying serial numbers, comments or embedded thumbnails.
  let tags;
  try {
    tags = await parse(bytes, {gps:true, exif:true, reviveValues:false, xmp:false, iptc:false, makerNote:false,
      pick:['DateTimeOriginal','OffsetTimeOriginal','GPSLatitude','GPSLatitudeRef','GPSLongitude','GPSLongitudeRef']});
  } catch { fail('Cannot read the photo metadata.',422); }
  const lat = tags?.latitude, lon = tags?.longitude;
  const located = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat)<=90 && Math.abs(lon)<=180 &&
    ['N','S'].includes(tags.GPSLatitudeRef) && ['E','W'].includes(tags.GPSLongitudeRef) && (lat!==0 || lon!==0);
  return {source:source.assetId ? 'verified attachment' : 'supplied metadata segment', saved:false,
    camera:located ? {lat,lon} : null,
    captureLocal:/^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}$/.test(tags?.DateTimeOriginal) ? tags.DateTimeOriginal : null,
    utcOffset:/^[+-]\d{2}:\d{2}$/.test(tags?.OffsetTimeOriginal) ? tags.OffsetTimeOriginal : null,
    limitation:'The camera may be outside the garden. Check the original view and confirm the pin. Metadata alone does not identify plants, boundaries or the date of construction.'};
}
