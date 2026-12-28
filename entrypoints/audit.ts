import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script';
import { audit } from '../src/engine/audit.ts';

export default defineUnlistedScript(() => audit());
