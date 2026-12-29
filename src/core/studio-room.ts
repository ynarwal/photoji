export const STUDIO_GB = 200;
const BYTES_PER_GB = 1000 ** 3;
export const STUDIO_BYTES = STUDIO_GB * BYTES_PER_GB;
const BIGGEST_PHOTO_BYTES = 25 * 1024 * 1024;
export const MOST_BYTES_TO_EXTEND = STUDIO_BYTES + BIGGEST_PHOTO_BYTES;
export const STUDIO_FULL = `Your Studio plan’s ${STUDIO_GB} GB is full`;
export const STUDIO_OVERFULL = `Your Studio plan holds more than its ${STUDIO_GB} GB, so events can’t be extended. Delete an event or photos you don’t need first.`;
