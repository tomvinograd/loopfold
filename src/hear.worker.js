// Listens to a whole song (one channel, 22050 a second). The ear itself is Keyfall's, copied to analyze.cjs.
import A from './analyze.cjs'; import { slim } from './chart.js';
onmessage = e => { try { postMessage({ heard: slim(A.listen(e.data)) }); } catch (x) { postMessage({ error: String(x) }); } };
