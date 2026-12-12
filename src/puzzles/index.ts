import type { PuzzleDef } from '../core/types';
import { secretBox } from './box';
import { burr } from './burr';
import { latch } from './latch';
import { lock } from './lock';
import { maze } from './maze';
import { slideEasy, slideHard } from './slide';

/** 순서 = 배우는 순서: 끌기 → 수 읽기 → 기울이기 → 순서 계획 → 기울이기+끌기 → 긴 계획 → 숨은 구조 */
export const PUZZLES: PuzzleDef[] = [latch, slideEasy, maze, lock, secretBox, slideHard, burr];
