import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';
import { run } from '../src/engine/start.ts';

// written out: WXT loads this file in Node and leaves out only what stands inside of this function
export default defineUnlistedScript(() => {
  run();
});
