import { it } from 'vitest';
import { runChunk } from './run';
it('gerador em todas as classes (parte 1/4)', () => runChunk(0, 4), 1800000);
