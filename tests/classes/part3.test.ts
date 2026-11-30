import { it } from 'vitest';
import { runChunk } from './run';
it('gerador em todas as classes (parte 4/4)', () => runChunk(3, 4), 1800000);
