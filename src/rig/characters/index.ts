// Every character the review page can show. Each one is registered here up
// front, so rigging a character never needs to touch this file.
import type { Character } from '../character';
import bean from './bean';
import crates from './crates';
import octopus from './octopus';
import sheep from './sheep';
import stickman from './stickman';
import skeleton from './skeleton';

export const characters: Character[] = [stickman, skeleton, octopus, sheep, bean, crates];

/** Characters that have at least one rigged animation. */
export const rigged = () => characters.filter((c) => Object.keys(c.rig.animations).length > 0);
