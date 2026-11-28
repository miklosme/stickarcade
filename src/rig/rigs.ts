// Every rig the review page can show. Add a character by adding its JSON
// here (see src/rig/data/ and RIGGING.md).
import stickman from './data/stickman.json';
import type { RigFile } from './skeletons';

export const rigs: RigFile[] = [stickman as unknown as RigFile];
