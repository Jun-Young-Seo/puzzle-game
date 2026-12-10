import type { PuzzleDef } from '../core/types';
import { secretBox } from './box';
import { burr, burrHard } from './burr';
import { latch } from './latch';

export const PUZZLES: PuzzleDef[] = [latch, burr, secretBox, burrHard];
