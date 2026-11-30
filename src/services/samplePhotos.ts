/**
 * Free-use (Wikimedia Commons) cattle breed photographs stored locally in public/images/breeds/
 * for reliable offline-first and production rendering.
 */
export const BREED_PHOTO_URLS = {
  holstein: '/images/breeds/holstein.jpg',
  girolando: '/images/breeds/girolando.jpg',
  gyr: '/images/breeds/gyr.jpg',
  brahman: '/images/breeds/brahman.jpg',
  angus: '/images/breeds/angus.jpg',
  jersey: '/images/breeds/jersey.jpg',
  simmental: '/images/breeds/simmental.jpg',
  normando: '/images/breeds/normando.jpg',
  pardoSuizo: '/images/breeds/pardo-suizo.jpg',
  nelore: '/images/breeds/nelore.jpg',
  hereford: '/images/breeds/hereford.jpg',
  charolais: '/images/breeds/charolais.jpg',
} as const;

export const COMMON_CATTLE_BREEDS = [
  'Holstein',
  'Girolando',
  'Gyr Lechero',
  'Brahman',
  'Jersey',
  'Black Angus',
  'Simmental',
  'Normando',
  'Pardo Suizo',
  'Nelore',
  'Hereford',
  'Charolais',
] as const;

export function getDefaultBreedPhoto(breedName?: string): string {
  const normalized = (breedName || '').toLowerCase();
  if (normalized.includes('girolando')) return BREED_PHOTO_URLS.girolando;
  if (normalized.includes('gyr') || normalized.includes('gir')) return BREED_PHOTO_URLS.gyr;
  if (normalized.includes('nelore')) return BREED_PHOTO_URLS.nelore;
  if (normalized.includes('brahman') || normalized.includes('cebú') || normalized.includes('cebu') || normalized.includes('guzerat')) {
    return BREED_PHOTO_URLS.brahman;
  }
  if (normalized.includes('angus') || normalized.includes('brangus')) return BREED_PHOTO_URLS.angus;
  if (normalized.includes('jersey')) return BREED_PHOTO_URLS.jersey;
  if (normalized.includes('simmental') || normalized.includes('simbrah')) return BREED_PHOTO_URLS.simmental;
  if (normalized.includes('normand')) return BREED_PHOTO_URLS.normando;
  if (normalized.includes('pardo') || normalized.includes('brown swiss') || normalized.includes('suizo')) {
    return BREED_PHOTO_URLS.pardoSuizo;
  }
  if (normalized.includes('hereford') || normalized.includes('braford')) return BREED_PHOTO_URLS.hereford;
  if (normalized.includes('charolais') || normalized.includes('charbray')) return BREED_PHOTO_URLS.charolais;
  return BREED_PHOTO_URLS.holstein;
}

/**
 * Resolves a valid, realistic photo URL for an animal.
 * Replaces legacy cartoon SVG data URLs or missing photos with the breed's real portrait.
 */
export function resolveAnimalPhoto(
  photoUrl?: string,
  breedComposition?: Array<{ breedName: string }>
): string {
  if (photoUrl && !photoUrl.startsWith('data:image/svg+xml')) {
    return photoUrl;
  }
  const primaryBreed = breedComposition?.[0]?.breedName;
  return getDefaultBreedPhoto(primaryBreed);
}

export const samplePhotos = {
  holstein: (_tag: string) => BREED_PHOTO_URLS.holstein,
  girolando: (_tag: string) => BREED_PHOTO_URLS.girolando,
  gyr: (_tag: string) => BREED_PHOTO_URLS.gyr,
  brahman: (_tag: string, _color: 'white' | 'red' = 'white') => BREED_PHOTO_URLS.brahman,
  angus: (_tag: string) => BREED_PHOTO_URLS.angus,
  jersey: (_tag: string) => BREED_PHOTO_URLS.jersey,
  simmental: (_tag: string) => BREED_PHOTO_URLS.simmental,
  normando: (_tag: string) => BREED_PHOTO_URLS.normando,
  pardoSuizo: (_tag: string) => BREED_PHOTO_URLS.pardoSuizo,
  nelore: (_tag: string) => BREED_PHOTO_URLS.nelore,
  hereford: (_tag: string) => BREED_PHOTO_URLS.hereford,
  charolais: (_tag: string) => BREED_PHOTO_URLS.charolais,
};
