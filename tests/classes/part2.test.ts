import { it } from 'vitest';
import { runChunk } from './run';
it('gerador em todas as classes (parte 3/4)', () => runChunk(2, 4), 1800000);
