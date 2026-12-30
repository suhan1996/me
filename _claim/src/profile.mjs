import { destination } from './rules.mjs';
import { validPhoto } from './photo.mjs';
import { validateSketch } from '../public/littlelink/sketch.js';

export function readProfile(value) {
  if (typeof value?.displayName !== 'string') return null;
  const displayName = value.displayName.trim();
  const { bio = '', links = [], photo = '', background = '' } = value;
  if (!displayName || displayName.length > 64 || typeof bio !== 'string' || bio.length > 280 ||
      !Array.isArray(links) || links.length > 5 || (photo !== '' && !validPhoto(photo)) ||
      typeof background !== 'string') return null;
  const result = { displayName, bio: bio.trim(), links: [], photo };
  for (const link of links) {
    const url = destination(link?.url);
    if (!url || url.length > 2048) return null;
    const label = link.label ?? '';
    if (typeof label !== 'string' || label.length > 48) return null;
    result.links.push({ url, label: label.trim() });
  }
  if (background.trim()) {
    try {
      validateSketch(background);
    } catch {
      return null;
    }
    result.background = background;
  }
  return result;
}
