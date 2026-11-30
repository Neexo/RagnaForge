import { it } from 'vitest';
import { runChunk } from './run';
it('gerador em todas as classes (parte 2/4)', () => runChunk(1, 4), 1800000);
