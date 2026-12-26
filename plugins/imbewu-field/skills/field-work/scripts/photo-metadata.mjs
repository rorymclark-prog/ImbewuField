// No directory discovery and no network. Output is for inspect_site_photo.
// JPEG may contain additional private EXIF fields including a small thumbnail.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { basename } from 'node:path';
const [file, ...extra] = process.argv.slice(2);
if (!file || extra.length) throw Error('Provide exactly one authorised JPEG path.');
const image = await readFile(file);
if (image.length < 4 || image.readUInt16BE(0) !== 0xffd8) throw Error('Expected an original JPEG.');
let jpegExifBase64 = null;
for (let i=2; i+4<=image.length;) {
  if (image[i] !== 0xff) break;
  while (image[i+1] === 0xff) i++;
  if (i+4>image.length || image[i+1]===0xda || image[i+1]===0xd9) break;
  const length = image.readUInt16BE(i+2);
  if (length<2 || i+2+length>image.length) throw Error('Damaged JPEG segment.');
  if (image[i+1] === 0xe1 && image.subarray(i+4,i+10).toString('hex') === '457869660000') {
    jpegExifBase64 = Buffer.concat([image.subarray(0,2),image.subarray(i,i+2+length),Buffer.from([255,217])]).toString('base64');
    break;
  }
  i += 2+length;
}
console.log(JSON.stringify({name:basename(file),sha256:createHash('sha256').update(image).digest('hex'),jpegExifBase64}));
